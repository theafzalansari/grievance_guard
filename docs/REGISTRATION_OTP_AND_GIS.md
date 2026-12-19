# Citizen Registration OTP & Officer/Department GIS Placeholders

## 1. Citizen Registration OTP (`registration_otps`)
- **Collection**: `registration_otps`
- **Indexes**: `otp_id` (unique), `(email_normalized, created_at)`, `expires_at` (`expireAfterSeconds=0` TTL).
- **Prototype Delivery Mode**: `REGISTRATION_OTP_MODE=database` stores the 6-digit OTP in MongoDB for development inspection without EmailJS/SMS/WhatsApp. Production environments reject `database` mode and require `hashed` mode paired with a real delivery provider.
- **Workflow**:
  1. `POST /api/v1/auth/register/initiate`: Validates registration, creates/updates unverified citizen (`is_active: false`, `is_verified: false`), stores 6-digit OTP (5-minute expiry), never returns OTP in API response.
  2. `POST /api/v1/auth/register/verify`: Validates 6-digit OTP, enforces expiry & max attempts (5), atomically consumes OTP (`find_one_and_update`), activates citizen (`is_active: true`, `is_verified: true`), and sets HttpOnly session cookies.
  3. `POST /api/v1/auth/register/resend`: Enforces 60s cooldown & max 3 resends, invalidates prior OTP, and stores a fresh OTP.
- **Security**: Unverified citizens are blocked at `/api/v1/auth/login`. No public endpoint exposes OTP values.

## 2. Officer & Department GIS Navigation Placeholders
- **Officer**: `/app/gis` (`OfficerGisPage`) — `GIS / Incident Map` in `PRIMARY_NAV_ITEMS`.
- **Department**: `/department/gis` (`DepartmentGisPage`) — `GIS / Incident Map` in department navigation, scoped to the user's department.
- Both pages render disabled filter previews (Area/Taluka, Category, Date Range) and an honest placeholder without simulated coordinates or fake analytics.
