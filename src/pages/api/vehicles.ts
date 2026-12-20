import type { APIRoute } from 'astro';
import {
  getDB,
  getVehicleById,
  createVehicle,
  updateVehicle,
  updateVehicleOdometer,
  deleteVehicle,
  createVehicleService,
  deleteVehicleService,
} from '../../lib/db';
import { parseJsonBody, jsonResponse } from '../../lib/security';
import { getLocalDateString } from '../../lib/milk';

const VALID_VEHICLE_TYPES = ['bike', 'scooter', 'car', 'ev', 'other'];
const VALID_FUEL_TYPES = ['petrol', 'diesel', 'cng', 'electric', 'hybrid'];
const VALID_SERVICE_TYPES = ['regular', 'oil', 'tyre', 'battery', 'repair', 'insurance', 'puc', 'wash', 'other'];

function optionalDate(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function optionalInt(val: unknown): number | null {
  if (val === '' || val === null || val === undefined) return null;
  const n = parseInt(String(val), 10);
  return isNaN(n) || n < 0 ? null : n;
}

export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const user = (locals as any).user;
  if (!user) return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);

  const data = await parseJsonBody(request);
  if (!data) return jsonResponse({ success: false, message: 'Invalid request payload.' }, 400);

  const action = String(data.action || '');
  const db = getDB(context);

  try {
    switch (action) {
      case 'save_vehicle': {
        const vehicleId = parseInt(String(data.id || '0'), 10);
        const name = typeof data.name === 'string' ? data.name.trim() : '';
        const vehicleType = VALID_VEHICLE_TYPES.includes(String(data.vehicle_type)) ? String(data.vehicle_type) : 'bike';
        const regNumber = typeof data.reg_number === 'string' ? data.reg_number.trim().toUpperCase() : '';
        const fuelType = VALID_FUEL_TYPES.includes(String(data.fuel_type)) ? String(data.fuel_type) : 'petrol';
        const currentKmRaw = parseInt(String(data.current_km ?? '0'), 10);
        const currentKm = isNaN(currentKmRaw) || currentKmRaw < 0 ? 0 : currentKmRaw;
        const intervalKmDefault = vehicleType === 'car' ? 10000 : 3000;
        const intervalKmRaw = parseInt(String(data.service_interval_km ?? intervalKmDefault), 10);
        const serviceIntervalKm = isNaN(intervalKmRaw) || intervalKmRaw <= 0 ? intervalKmDefault : intervalKmRaw;
        const intervalDaysRaw = parseInt(String(data.service_interval_days ?? '180'), 10);
        const serviceIntervalDays = isNaN(intervalDaysRaw) || intervalDaysRaw <= 0 ? 180 : intervalDaysRaw;
        const active = data.active === false || data.active === '0' || data.active === 0 ? 0 : 1;

        if (!name) {
          return jsonResponse({ success: false, message: 'Vehicle name is required.' }, 400);
        }

        const payload = {
          name,
          vehicle_type: vehicleType,
          reg_number: regNumber,
          fuel_type: fuelType,
          current_km: currentKm,
          service_interval_km: serviceIntervalKm,
          service_interval_days: serviceIntervalDays,
          next_service_km: optionalInt(data.next_service_km),
          next_service_date: optionalDate(data.next_service_date),
          insurance_provider: typeof data.insurance_provider === 'string' ? data.insurance_provider.trim() : '',
          insurance_policy_no: typeof data.insurance_policy_no === 'string' ? data.insurance_policy_no.trim() : '',
          insurance_expiry: optionalDate(data.insurance_expiry),
          puc_expiry: optionalDate(data.puc_expiry),
          rc_expiry: optionalDate(data.rc_expiry),
          active,
          notes: typeof data.notes === 'string' ? data.notes.trim() : '',
        };

        if (vehicleId > 0) {
          const changes = await updateVehicle(db, vehicleId, user.userId, payload);
          if (!changes) return jsonResponse({ success: false, message: 'Vehicle not found.' }, 404);
          return jsonResponse({ success: true, id: vehicleId });
        }

        const createdId = await createVehicle(db, user.userId, payload);
        return jsonResponse({ success: true, id: createdId });
      }

      case 'update_odometer': {
        const vehicleId = parseInt(String(data.id || '0'), 10);
        const currentKm = parseInt(String(data.current_km ?? ''), 10);
        if (!vehicleId || isNaN(currentKm) || currentKm < 0) {
          return jsonResponse({ success: false, message: 'Vehicle ID and valid odometer km are required.' }, 400);
        }
        const changes = await updateVehicleOdometer(db, vehicleId, user.userId, currentKm);
        if (!changes) return jsonResponse({ success: false, message: 'Vehicle not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'delete_vehicle': {
        const vehicleId = parseInt(String(data.id || '0'), 10);
        if (!vehicleId) return jsonResponse({ success: false, message: 'Vehicle ID is required.' }, 400);
        const changes = await deleteVehicle(db, vehicleId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Vehicle not found.' }, 404);
        return jsonResponse({ success: true });
      }

      case 'add_service': {
        const vehicleId = parseInt(String(data.vehicle_id || '0'), 10);
        const serviceType = VALID_SERVICE_TYPES.includes(String(data.service_type)) ? String(data.service_type) : 'regular';
        const serviceDate = optionalDate(data.service_date) || getLocalDateString();
        const odometerKm = optionalInt(data.odometer_km);
        const cost = parseFloat(String(data.cost ?? '0'));
        const garageName = typeof data.garage_name === 'string' ? data.garage_name.trim() : '';
        const nextDueKm = optionalInt(data.next_due_km);
        const nextDueDate = optionalDate(data.next_due_date);
        const notes = typeof data.notes === 'string' ? data.notes.trim() : '';

        if (!vehicleId) {
          return jsonResponse({ success: false, message: 'Vehicle selection is required.' }, 400);
        }
        if (isNaN(cost) || cost < 0) {
          return jsonResponse({ success: false, message: 'Cost must be a valid non-negative number.' }, 400);
        }

        const vehicle = (await getVehicleById(db, vehicleId, user.userId)) as any;
        if (!vehicle) return jsonResponse({ success: false, message: 'Vehicle not found.' }, 404);

        const serviceId = await createVehicleService(db, vehicleId, {
          service_type: serviceType,
          service_date: serviceDate,
          odometer_km: odometerKm,
          cost,
          garage_name: garageName,
          next_due_km: nextDueKm,
          next_due_date: nextDueDate,
          notes,
        });

        // Automatically sync vehicle odometer & due/expiry dates when supplied
        const updates: string[] = [];
        const params: any[] = [];

        if (odometerKm !== null && odometerKm > Number(vehicle.current_km || 0)) {
          updates.push('current_km = ?');
          params.push(odometerKm);
        }
        if (serviceType === 'insurance' && nextDueDate) {
          updates.push('insurance_expiry = ?');
          params.push(nextDueDate);
        } else if (serviceType === 'puc' && nextDueDate) {
          updates.push('puc_expiry = ?');
          params.push(nextDueDate);
        } else {
          if (nextDueKm !== null) {
            updates.push('next_service_km = ?');
            params.push(nextDueKm);
          }
          if (nextDueDate) {
            updates.push('next_service_date = ?');
            params.push(nextDueDate);
          }
        }

        if (updates.length > 0) {
          updates.push("updated_at = datetime('now')");
          params.push(vehicleId, user.userId);
          await db.prepare(`UPDATE vehicles SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).bind(...params).run();
        }

        return jsonResponse({ success: true, id: serviceId });
      }

      case 'delete_service': {
        const serviceId = parseInt(String(data.id || '0'), 10);
        if (!serviceId) return jsonResponse({ success: false, message: 'Service log ID is required.' }, 400);
        const changes = await deleteVehicleService(db, serviceId, user.userId);
        if (!changes) return jsonResponse({ success: false, message: 'Service log not found.' }, 404);
        return jsonResponse({ success: true });
      }

      default:
        return jsonResponse({ success: false, message: 'Invalid action.' }, 400);
    }
  } catch (err) {
    console.error('Vehicles API error:', err);
    return jsonResponse({ success: false, message: 'Unable to process vehicle request.' }, 500);
  }
};
