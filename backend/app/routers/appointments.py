"""
Router: Appointment management.

GET /api/appointments       — List all appointments
GET /api/appointments/:id   — Get a specific appointment
"""

from fastapi import APIRouter

from app.db.appointments import list_appointments, get_appointment

router = APIRouter()


@router.get("")
async def list_all():
    """List all appointments."""
    return await list_appointments()


@router.get("/{appt_id}")
async def get_one(appt_id: str):
    """Get a specific appointment by ID."""
    result = await get_appointment(appt_id)
    if not result:
        return {"error": "Appointment not found"}, 404
    return result
