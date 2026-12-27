import json
import os
import logging
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel
from typing import List, Optional

from database import get_db
from schemas import EditUserRequest
from auth_utils import get_current_user, require_hr, org_guard
from audit_utils import log_action, log_field_change
import models

log = logging.getLogger(__name__)


def _send_merge_email(primary: models.User, secondary_email: str, secondary_name: str):
    api_key   = os.getenv("RESEND_API_KEY")
    from_addr = os.getenv("EMAIL_FROM", "hr@ikanfm.co.uk")
    if not api_key:
        log.info("[MERGE] RESEND_API_KEY not set — would notify %s", primary.email)
        return
    try:
        import resend
        resend.api_key = api_key

        subject = f"Your staff record has been merged — Staff ID: {primary.staff_id or 'TBC'}"
        body = f"""Dear {primary.first_name},

We are writing to inform you that we identified more than one staff record in our system under your name or details.

Your records have now been merged into a single account. Please use the following details when logging into the staff portal:

  Staff ID:  {primary.staff_id or 'TBC'}
  Email:     {primary.email}

All shift records, holidays, training and other history associated with any previous accounts have been transferred to your main record.

If you believe this has been done in error, or if you have any questions, please contact HR at hr@ikanfm.co.uk.

Yours sincerely,

HR Department
Ikan Facilities Management Ltd
Web: www.ikanfm.co.uk"""

        resend.Emails.send({
            "from":    f"Ikan FM HR <{from_addr}>",
            "to":      [primary.email],
            "subject": subject,
            "text":    body,
        })

        # If the secondary had a different email, notify that address too
        if secondary_email and secondary_email.lower() != primary.email.lower():
            sec_body = f"""Dear {secondary_name},

We are writing to inform you that we identified more than one staff record in our system for you.

Your records have been consolidated. Your active staff account is now:

  Email:    {primary.email}
  Staff ID: {primary.staff_id or 'TBC'}

Please use the above email address to log in going forward. If you have any questions please contact HR at hr@ikanfm.co.uk.

Yours sincerely,

HR Department
Ikan Facilities Management Ltd
Web: www.ikanfm.co.uk"""
            resend.Emails.send({
                "from":    f"Ikan FM HR <{from_addr}>",
                "to":      [secondary_email],
                "subject": "Your staff account has been consolidated",
                "text":    sec_body,
            })

        log.info("[MERGE] Merge notification sent to %s", primary.email)
    except Exception as exc:
        log.error("[MERGE] Failed to send merge notification: %s", exc)

router = APIRouter()


def _build_staff_response(users, db):
    """Shared serialiser for both active and archived staff lists."""
    import pytz
    uk = pytz.timezone('Europe/London')
    user_ids = [u.id for u in users]

    first_clocks = {}
    last_clocks  = {}
    if user_ids:
        first_rows = (
            db.query(
                models.ClockEvent.user_id,
                func.min(models.ClockEvent.timestamp).label('ts'),
            )
            .filter(
                models.ClockEvent.user_id.in_(user_ids),
                models.ClockEvent.event_type == models.ClockEventType.clock_in,
            )
            .group_by(models.ClockEvent.user_id)
            .all()
        )
        for row in first_rows:
            first_clocks[row.user_id] = row.ts.astimezone(uk).date().isoformat()

        last_rows = (
            db.query(
                models.ClockEvent.user_id,
                func.max(models.ClockEvent.timestamp).label('ts'),
            )
            .filter(
                models.ClockEvent.user_id.in_(user_ids),
                models.ClockEvent.event_type == models.ClockEventType.clock_in,
            )
            .group_by(models.ClockEvent.user_id)
            .all()
        )
        for row in last_rows:
            last_clocks[row.user_id] = row.ts.astimezone(uk).date().isoformat()

    return [
        {
            "last_clock_in":         last_clocks.get(u.id),
            # Identity
            "id":                    u.id,
            "staff_id":              u.staff_id,
            "payroll_number":        u.payroll_number,
            "full_name":             u.full_name,
            "email":                 u.email,
            # Personal
            "title":                 u.title,
            "first_name":            u.first_name,
            "last_name":             u.last_name,
            "date_of_birth":         str(u.date_of_birth) if u.date_of_birth else None,
            "nationality":           u.nationality,
            "phone":                 u.phone,
            # Address
            "address_line1":         u.address_line1,
            "address_line2":         u.address_line2,
            "city":                  u.city,
            "postcode":              u.postcode,
            "full_address":          u.full_address,
            # Employment
            "pay_rate":              u.pay_rate,
            "employment_start_date": str(u.employment_start_date) if u.employment_start_date else None,
            "first_clock_in":        first_clocks.get(u.id),
            "assigned_site_id":      u.assigned_site_id,
            "assigned_sites":        u.assigned_sites,
            "right_to_work":         u.right_to_work,
            "staff_type":            u.staff_type or 'payroll',
            # SIA / compliance
            "ni_number":             u.ni_number,
            "sia_licence":           u.sia_licence,
            "sia_expiry":            str(u.sia_expiry) if u.sia_expiry else None,
            # Next of kin
            "nok_name":              u.nok_name,
            "nok_phone":             u.nok_phone,
            "nok_relation":          u.nok_relation,
            # Declarations
            "decl_policy":           u.decl_policy,
            "decl_portal":           u.decl_portal,
            "decl_line_manager":     u.decl_line_manager,
            "decl_pay_schedule":     u.decl_pay_schedule,
            "decl_trained":          u.decl_trained,
            "decl_accurate":         u.decl_accurate,
            "decl_contact":          u.decl_contact,
            # Role
            "role":                  u.role.value if u.role else 'staff',
            # Meta
            "is_active":             u.is_active,
            "is_blocked":            u.is_blocked,
            "is_archived":           bool(u.is_archived),
            "archived_at":           u.archived_at.isoformat() if u.archived_at else None,
            "registered_at":         u.registered_at.isoformat() if u.registered_at else None,
            "activated_at":          u.activated_at.isoformat() if u.activated_at else None,
        }
        for u in users
    ]


@router.get("/all")
def list_staff(
    db: Session = Depends(get_db),
    hr: models.User = Depends(require_hr),
):
    import pytz
    uk      = pytz.timezone('Europe/London')
    cutoff  = datetime.now(timezone.utc) - timedelta(weeks=6)
    org_id  = hr.organisation_id

    # Auto-archive: registered (is_active=True) staff with no clock-in in 6 weeks.
    # Pending/awaiting-registration staff (is_active=False) are excluded — they are
    # visible in the Registrations panel and should not be silently swept to archive.
    #
    # Grace period is enforced at the SQL level (activated_at < cutoff) so there is
    # no risk of Python timezone-comparison edge cases silently skipping the check.
    # Staff with NULL activated_at (pre-feature rows) are always included as candidates.
    # Staff restored from archive get activated_at = now() on unarchive, so they are
    # excluded from candidates for the next 6 weeks — preventing immediate re-archival.
    from sqlalchemy import or_ as _or
    candidates = db.query(models.User).filter(
        models.User.role            == models.UserRole.staff,
        models.User.is_active       == True,
        models.User.is_archived.isnot(True),
        models.User.organisation_id == org_id,
        # Only consider staff whose activation/restore is older than the cutoff.
        # NULL activated_at = legacy rows activated before this column existed; include them.
        _or(
            models.User.activated_at.is_(None),
            models.User.activated_at < cutoff,
        ),
    ).all()

    if candidates:
        cand_ids = [u.id for u in candidates]
        recent_users = {
            row.user_id for row in db.query(models.ClockEvent.user_id)
            .filter(
                models.ClockEvent.user_id.in_(cand_ids),
                models.ClockEvent.event_type == models.ClockEventType.clock_in,
                models.ClockEvent.timestamp  >= cutoff,
            )
            .distinct()
            .all()
        }
        # Staff with an approved holiday ending after the 6-week cutoff are exempt
        holiday_exempt = {
            row.user_id for row in db.query(models.Holiday.user_id)
            .filter(
                models.Holiday.user_id.in_(cand_ids),
                models.Holiday.status   == models.HolidayStatus.approved,
                models.Holiday.to_date  >= cutoff.date(),
            )
            .distinct()
            .all()
        }

        archived_any = False
        for u in candidates:
            if u.id in recent_users:
                continue  # clocked in within 6 weeks — keep
            if u.id in holiday_exempt:
                continue  # on approved holiday — keep
            log_field_change(db, u, None, 'is_archived', False, True, source='auto-archive')
            u.is_archived = True
            u.archived_at = datetime.now(timezone.utc)
            archived_any = True
        if archived_any:
            db.commit()

    # Active list: only registered staff (is_active=True), not archived.
    # is_active=False (awaiting registration) staff are excluded here — they belong
    # in the Registrations panel, not in Staff Records.
    q = db.query(models.User).filter(
        models.User.role            == models.UserRole.staff,
        models.User.is_active       == True,
        models.User.is_archived.isnot(True),
    )
    if hr.role != models.UserRole.superadmin:
        q = q.filter(models.User.organisation_id == org_id)

    users = q.order_by(models.User.last_name).all()
    return _build_staff_response(users, db)


@router.get("/archived")
def list_archived_staff(
    db: Session = Depends(get_db),
    hr: models.User = Depends(require_hr),
):
    q = db.query(models.User).filter(
        models.User.role        == models.UserRole.staff,
        models.User.is_archived == True,
    )
    if hr.role != models.UserRole.superadmin:
        q = q.filter(models.User.organisation_id == hr.organisation_id)

    users = q.order_by(models.User.last_name).all()
    return _build_staff_response(users, db)


@router.patch("/{user_id}")
def update_staff(
    user_id: int,
    req:     EditUserRequest,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)

    # Role (staff ↔ manager only — HR/superadmin must not be demoted this way)
    if req.role is not None and req.role in ('staff', 'manager'):
        if models.UserRole(req.role) != u.role:
            log_field_change(db, u, hr, 'role', u.role.value, req.role)
        u.role = models.UserRole(req.role)
    # Employment
    if req.staff_id is not None and req.staff_id != u.staff_id:
        if hr.role != models.UserRole.superadmin:
            raise HTTPException(403, "Only superadmin can change Staff ID")
        log_field_change(db, u, hr, 'staff_id', u.staff_id, req.staff_id)
        u.staff_id = req.staff_id
    if req.payroll_number is not None and (req.payroll_number or None) != u.payroll_number:
        log_field_change(db, u, hr, 'payroll_number', u.payroll_number, req.payroll_number)
        u.payroll_number = req.payroll_number or None
    if req.employment_start_date is not None: u.employment_start_date = req.employment_start_date
    if req.pay_rate              is not None: u.pay_rate              = req.pay_rate
    if req.assigned_site_id      is not None: u.assigned_site_id      = req.assigned_site_id
    if req.assigned_sites        is not None: u.assigned_sites        = req.assigned_sites or None
    if req.right_to_work         is not None: u.right_to_work         = req.right_to_work
    if req.staff_type            is not None: u.staff_type            = req.staff_type if req.staff_type in ('payroll', 'subcontract') else 'payroll'
    # SIA / compliance
    if req.ni_number             is not None: u.ni_number             = req.ni_number.upper() if req.ni_number else None
    if req.sia_licence           is not None: u.sia_licence           = req.sia_licence
    if req.sia_expiry            is not None: u.sia_expiry            = req.sia_expiry
    # Personal
    if req.title                 is not None: u.title                 = req.title or None
    if req.first_name            is not None: u.first_name            = req.first_name
    if req.last_name             is not None: u.last_name             = req.last_name
    if req.date_of_birth         is not None: u.date_of_birth         = req.date_of_birth
    if req.nationality           is not None: u.nationality           = req.nationality or None
    if req.phone                 is not None: u.phone                 = req.phone or None
    # Address
    if req.address_line1         is not None: u.address_line1         = req.address_line1 or None
    if req.address_line2         is not None: u.address_line2         = req.address_line2 or None
    if req.city                  is not None: u.city                  = req.city or None
    if req.postcode              is not None: u.postcode              = req.postcode or None
    # Next of kin
    if req.nok_name              is not None: u.nok_name              = req.nok_name or None
    if req.nok_phone             is not None: u.nok_phone             = req.nok_phone or None
    if req.nok_relation          is not None: u.nok_relation          = req.nok_relation or None

    db.commit()
    return {"message": "Updated", "id": u.id}


class BulkDeleteRequest(BaseModel):
    user_ids: List[int]


@router.delete("/{user_id}")
def delete_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only delete staff accounts")
    if not u.is_active or u.is_blocked:
        raise HTTPException(403, "Suspended accounts cannot be deleted. Reactivate the account first.")
    db.delete(u)
    db.commit()
    return {"message": "Deleted", "id": user_id}


@router.delete("/bulk/delete")
def bulk_delete_staff(
    req: BulkDeleteRequest,
    db:  Session = Depends(get_db),
    hr:  models.User = Depends(require_hr),
):
    users = db.query(models.User).filter(models.User.id.in_(req.user_ids)).all()
    deleted = 0
    for u in users:
        try:
            org_guard(hr, u.organisation_id)
        except HTTPException:
            continue
        if u.role != models.UserRole.staff:
            continue
        if not u.is_active or u.is_blocked:
            continue
        db.delete(u)
        deleted += 1
    db.commit()
    return {"deleted": deleted}


class BulkBlockRequest(BaseModel):
    user_ids: List[int]


@router.post("/{user_id}/block")
def block_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only block staff accounts")
    log_field_change(db, u, hr, 'is_blocked', False, True)
    u.is_blocked = True
    u.is_archived = True
    u.archived_at = datetime.now(timezone.utc)
    log_action(db, u.organisation_id, hr, 'staff.block', 'staff', u.id, u.full_name)
    db.commit()
    return {"message": "Access blocked", "id": u.id}


@router.post("/{user_id}/unblock")
def unblock_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only unblock staff accounts")
    log_field_change(db, u, hr, 'is_blocked', True, False)
    u.is_blocked  = False
    u.is_archived = False
    u.archived_at = None
    if not u.is_active:
        log_field_change(db, u, hr, 'is_active', False, True)
        u.is_active = True
    log_action(db, u.organisation_id, hr, 'staff.unblock', 'staff', u.id, u.full_name)
    db.commit()
    return {"message": "Access restored", "id": u.id}


@router.post("/{user_id}/reactivate")
def reactivate_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only reactivate staff accounts")
    if u.is_active and not u.is_blocked:
        raise HTTPException(400, "Account is already active")
    if not u.is_active:
        log_field_change(db, u, hr, 'is_active', False, True)
        u.is_active = True
    if u.is_blocked:
        log_field_change(db, u, hr, 'is_blocked', True, False)
        u.is_blocked = False
    u.is_archived = False
    u.archived_at = None
    # Clear GPS failure records so the failure counter resets
    db.query(models.ClockFailure).filter(
        models.ClockFailure.user_id        == user_id,
        models.ClockFailure.failure_reason == 'gps_mismatch',
    ).delete(synchronize_session=False)
    log_action(db, u.organisation_id, hr, 'staff.reactivate', 'staff', u.id, u.full_name)
    db.commit()
    return {"message": f"{u.full_name} reactivated successfully", "id": u.id}


@router.post("/{user_id}/archive")
def archive_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only archive staff accounts")
    log_field_change(db, u, hr, 'is_archived', False, True)
    u.is_archived = True
    u.archived_at = datetime.now(timezone.utc)
    log_action(db, u.organisation_id, hr, 'staff.archive', 'staff', u.id, u.full_name)
    db.commit()
    return {"message": f"{u.full_name} archived", "id": u.id}


@router.post("/{user_id}/unarchive")
def unarchive_staff(
    user_id: int,
    db:      Session = Depends(get_db),
    hr:      models.User = Depends(require_hr),
):
    u = db.query(models.User).filter(models.User.id == user_id).first()
    if not u:
        raise HTTPException(404, "User not found")
    org_guard(hr, u.organisation_id)
    if u.role != models.UserRole.staff:
        raise HTTPException(403, "Can only unarchive staff accounts")
    log_field_change(db, u, hr, 'is_archived', True, False)
    u.is_archived = False
    u.archived_at = None
    # Reset activated_at so the auto-archive grace period (6 weeks from activated_at)
    # protects this person on the next GET /staff/all call. Without this, the loop
    # immediately re-archives them because their last clock-in is still > 6 weeks ago.
    u.activated_at = datetime.now(timezone.utc)
    log_action(db, u.organisation_id, hr, 'staff.unarchive', 'staff', u.id, u.full_name)
    db.commit()
    return {"message": f"{u.full_name} restored to active records", "id": u.id}


@router.post("/bulk/block")
def bulk_block_staff(
    req: BulkBlockRequest,
    db:  Session = Depends(get_db),
    hr:  models.User = Depends(require_hr),
):
    users = db.query(models.User).filter(models.User.id.in_(req.user_ids)).all()
    blocked = 0
    for u in users:
        try:
            org_guard(hr, u.organisation_id)
        except HTTPException:
            continue
        if u.role != models.UserRole.staff:
            continue
        u.is_blocked = True
        blocked += 1
    db.commit()
    return {"blocked": blocked}


@router.get("/profile-changes")
def list_profile_changes(
    db: Session = Depends(get_db),
    hr: models.User = Depends(require_hr),
):
    import pytz
    uk = pytz.timezone('Europe/London')
    q = db.query(models.ProfileChangeLog).filter(
        models.ProfileChangeLog.is_acknowledged == False,
    )
    if hr.role != models.UserRole.superadmin:
        q = q.filter(models.ProfileChangeLog.organisation_id == hr.organisation_id)
    logs = q.order_by(models.ProfileChangeLog.changed_at.desc()).limit(50).all()
    return [
        {
            "id":           l.id,
            "user_id":      l.user_id,
            "full_name":    l.user.full_name if l.user else "Unknown",
            "staff_id":     l.user.staff_id if l.user else None,
            "changed_at":   l.changed_at.astimezone(uk).isoformat() if l.changed_at else None,
            "changes":      json.loads(l.changes_json),
        }
        for l in logs
    ]


@router.post("/profile-changes/{log_id}/acknowledge")
def acknowledge_profile_change(
    log_id: int,
    db:     Session = Depends(get_db),
    hr:     models.User = Depends(require_hr),
):
    log = db.query(models.ProfileChangeLog).filter(models.ProfileChangeLog.id == log_id).first()
    if not log:
        raise HTTPException(404, "Notice not found")
    org_guard(hr, log.organisation_id)
    log.is_acknowledged = True
    db.commit()
    return {"message": "Acknowledged"}


@router.get("/duplicates")
def list_duplicates(
    db: Session = Depends(get_db),
    hr: models.User = Depends(require_hr),
):
    """Return groups of staff sharing an NI number, SIA licence, or name+DOB+phone."""
    q = db.query(models.User).filter(
        models.User.role      == models.UserRole.staff,
        models.User.is_active == True,
    )
    if hr.role != models.UserRole.superadmin:
        q = q.filter(models.User.organisation_id == hr.organisation_id)
    all_staff = q.all()

    from collections import defaultdict
    ni_map   = defaultdict(list)
    sia_map  = defaultdict(list)
    name_map = defaultdict(list)
    for u in all_staff:
        if u.ni_number:
            ni_map[u.ni_number.upper()].append(u.id)
        if u.sia_licence:
            sia_map[u.sia_licence.strip()].append(u.id)
        if u.first_name and u.last_name and u.date_of_birth and u.phone:
            key = f"{u.first_name.lower()}|{u.last_name.lower()}|{u.date_of_birth}|{u.phone}"
            name_map[key].append(u.id)

    pair_reason: dict[tuple, str] = {}
    for ids in ni_map.values():
        if len(ids) > 1:
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    pair_reason.setdefault((min(ids[i], ids[j]), max(ids[i], ids[j])), "ni_number")
    for ids in sia_map.values():
        if len(ids) > 1:
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    pair_reason.setdefault((min(ids[i], ids[j]), max(ids[i], ids[j])), "sia_licence")
    for ids in name_map.values():
        if len(ids) > 1:
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)):
                    pair_reason.setdefault((min(ids[i], ids[j]), max(ids[i], ids[j])), "name_dob_phone")

    user_map = {u.id: u for u in all_staff}
    result = []
    for (id_a, id_b), reason in pair_reason.items():
        ua, ub = user_map.get(id_a), user_map.get(id_b)
        if ua and ub:
            result.append({
                "ids":    [ua.id, ub.id],
                "reason": reason,
                "records": [
                    {"id": u.id, "full_name": u.full_name, "staff_id": u.staff_id,
                     "email": u.email, "ni_number": u.ni_number, "sia_licence": u.sia_licence,
                     "date_of_birth": str(u.date_of_birth) if u.date_of_birth else None,
                     "phone": u.phone,
                     "registered_at": u.registered_at.isoformat() if u.registered_at else None,
                     "activated_at":  u.activated_at.isoformat()  if u.activated_at  else None}
                    for u in (ua, ub)
                ],
            })
    return result


class MergeRequest(BaseModel):
    primary_id:    int         # record to keep (newer — takes field primacy)
    secondary_id:  int         # record to absorb then delete
    keep_staff_id: str | None = None  # explicit staff ID to apply; None = keep primary's existing ID


@router.post("/merge")
def merge_staff(
    req: MergeRequest,
    db:  Session = Depends(get_db),
    hr:  models.User = Depends(require_hr),
):
    primary   = db.query(models.User).filter(models.User.id == req.primary_id).first()
    secondary = db.query(models.User).filter(models.User.id == req.secondary_id).first()
    if not primary or not secondary:
        raise HTTPException(404, "One or both staff records not found")
    org_guard(hr, primary.organisation_id)
    org_guard(hr, secondary.organisation_id)

    # Re-parent simple records from secondary → primary
    for Model, fk in [
        (models.ClockEvent,       models.ClockEvent.user_id),
        (models.ClockFailure,     models.ClockFailure.user_id),
        (models.Timelog,          models.Timelog.user_id),
        (models.Holiday,          models.Holiday.user_id),
        (models.ProfileChangeLog, models.ProfileChangeLog.user_id),
        (models.IncidentReport,   models.IncidentReport.user_id),
    ]:
        db.query(Model).filter(fk == secondary.id).update({fk: primary.id}, synchronize_session=False)

    # Messages — re-parent both sent_by and recipient_id
    db.query(models.Message).filter(models.Message.sent_by == secondary.id).update(
        {models.Message.sent_by: primary.id}, synchronize_session=False
    )
    db.query(models.Message).filter(models.Message.recipient_id == secondary.id).update(
        {models.Message.recipient_id: primary.id}, synchronize_session=False
    )

    # DocReadConfirmation — re-parent, skip if primary already confirmed the same doc
    sec_confirms = db.query(models.DocReadConfirmation).filter(
        models.DocReadConfirmation.user_id == secondary.id
    ).all()
    for dc in sec_confirms:
        clash = db.query(models.DocReadConfirmation).filter(
            models.DocReadConfirmation.user_id == primary.id,
            models.DocReadConfirmation.doc_key == dc.doc_key,
        ).first()
        if clash:
            db.delete(dc)
        else:
            dc.user_id = primary.id

    # Training enrollment — keep primary's; absorb secondary's only if primary lacks one
    primary_enrol   = db.query(models.TrainingEnrollment).filter(models.TrainingEnrollment.user_id == primary.id).first()
    secondary_enrol = db.query(models.TrainingEnrollment).filter(models.TrainingEnrollment.user_id == secondary.id).first()
    if secondary_enrol:
        if primary_enrol:
            db.delete(secondary_enrol)
        else:
            secondary_enrol.user_id = primary.id

    # Training progress — re-parent avoiding duplicate module keys
    sec_progress = db.query(models.TrainingProgress).filter(models.TrainingProgress.user_id == secondary.id).all()
    for sp in sec_progress:
        clash = db.query(models.TrainingProgress).filter(
            models.TrainingProgress.user_id == primary.id,
            models.TrainingProgress.module  == sp.module,
        ).first()
        if clash:
            db.delete(sp)
        else:
            sp.user_id = primary.id

    secondary_name  = secondary.full_name
    secondary_email = secondary.email

    # Apply the chosen staff ID before deleting secondary
    if req.keep_staff_id and req.keep_staff_id.strip():
        primary.staff_id = req.keep_staff_id.strip()

    db.delete(secondary)
    db.commit()

    # Refresh primary to get updated staff_id before emailing
    db.refresh(primary)
    _send_merge_email(primary, secondary_email, secondary_name)

    return {"message": f"Merged: {secondary_name} absorbed into {primary.full_name}", "primary_id": primary.id}


# ── Bulk CSV import ───────────────────────────────────────────────────────────

class ImportRow(BaseModel):
    first_name:            str
    last_name:             str
    email:                 str
    phone:                 Optional[str] = None
    date_of_birth:         Optional[str] = None
    nationality:           Optional[str] = None
    ni_number:             Optional[str] = None
    sia_licence:           Optional[str] = None
    sia_expiry:            Optional[str] = None
    address_line1:         Optional[str] = None
    address_line2:         Optional[str] = None
    city:                  Optional[str] = None
    postcode:              Optional[str] = None
    staff_id:              Optional[str] = None
    employment_start_date: Optional[str] = None
    nok_name:              Optional[str] = None
    nok_phone:             Optional[str] = None
    nok_relation:          Optional[str] = None


class ImportRequest(BaseModel):
    staff: List[ImportRow]


@router.post("/import")
def import_staff_csv(
    body: ImportRequest,
    db:   Session     = Depends(get_db),
    hr:   models.User = Depends(require_hr),
):
    import re
    import uuid
    from datetime import date
    from auth_utils import hash_password

    EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')

    existing_emails = {
        u.email.lower()
        for u in db.query(models.User.email).filter(
            models.User.organisation_id == hr.organisation_id
        ).all()
    }

    created = 0
    skipped = 0
    errors  = []

    for i, row in enumerate(body.staff, start=1):
        email = (row.email or '').strip().lower()

        if not email or not EMAIL_RE.match(email):
            errors.append({'row': i, 'email': email, 'reason': 'Invalid or missing email'})
            continue
        if not (row.first_name or '').strip() or not (row.last_name or '').strip():
            errors.append({'row': i, 'email': email, 'reason': 'First name and last name are required'})
            continue
        if email in existing_emails:
            skipped += 1
            continue

        dob = None
        if row.date_of_birth:
            try:
                dob = date.fromisoformat(row.date_of_birth.strip())
            except ValueError:
                errors.append({'row': i, 'email': email, 'reason': f'Invalid date_of_birth: {row.date_of_birth}'})
                continue

        sia_exp = None
        if row.sia_expiry:
            try:
                sia_exp = date.fromisoformat(row.sia_expiry.strip())
            except ValueError:
                errors.append({'row': i, 'email': email, 'reason': f'Invalid sia_expiry: {row.sia_expiry}'})
                continue

        emp_start = None
        if row.employment_start_date:
            try:
                emp_start = date.fromisoformat(row.employment_start_date.strip())
            except ValueError:
                pass  # non-fatal — leave as None

        u = models.User(
            organisation_id       = hr.organisation_id,
            role                  = models.UserRole.staff,
            email                 = email,
            hashed_password       = hash_password(str(uuid.uuid4())),
            is_active             = True,
            activated_at          = datetime.now(timezone.utc),
            first_name            = row.first_name.strip(),
            last_name             = row.last_name.strip(),
            phone                 = row.phone or None,
            date_of_birth         = dob,
            nationality           = row.nationality or None,
            ni_number             = row.ni_number.strip().upper() if row.ni_number else None,
            sia_licence           = row.sia_licence or None,
            sia_expiry            = sia_exp,
            address_line1         = row.address_line1 or None,
            address_line2         = row.address_line2 or None,
            city                  = row.city or None,
            postcode              = row.postcode.strip().upper() if row.postcode else None,
            staff_id              = row.staff_id.strip() if row.staff_id else 'TBC',
            employment_start_date = emp_start,
            nok_name              = row.nok_name or None,
            nok_phone             = row.nok_phone or None,
            nok_relation          = row.nok_relation or None,
        )
        db.add(u)
        existing_emails.add(email)
        created += 1

    if created:
        log_action(
            db, hr.organisation_id, hr,
            'staff.import', 'staff', None, None,
            detail={'created': created, 'skipped': skipped, 'errors': len(errors)},
        )
    db.commit()

    return {'created': created, 'skipped': skipped, 'errors': errors}
