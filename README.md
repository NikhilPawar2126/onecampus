# OneCampus — Unified Digital Identity & Smart Campus Platform

OneCampus connects student identities, dynamic service permissions, gate security, hostel, library, mess, events, fee payments, and examination hall tickets into one role-scoped platform.

## Tech Stack

- **Frontend / Backend**: Next.js 16 + React 19 + TypeScript
- **Database & ORM**: PostgreSQL + Drizzle ORM (`drizzle-orm` / `drizzle-kit`)
- **Authentication**: Better Auth (`better-auth`)
- **QR & PDF**: `qrcode.react`, `html5-qrcode`, `qrcode`, `jspdf`
- **Charts & UI**: Recharts, Lucide React, Tailwind CSS + custom blue Neumorphism theme

---

## 1. Environment Configuration

Create `.env.local` in the project root (`cp .env.example .env.local`):

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/onecampus
BETTER_AUTH_SECRET=<generated_secret>
BETTER_AUTH_URL=http://localhost:3000
ONECAMPUS_BOOTSTRAP_TOKEN=<generated_token>
```

Generate secure random values for `BETTER_AUTH_SECRET` and `ONECAMPUS_BOOTSTRAP_TOKEN`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

---

## 2. Database Migrations & Seed Setup

Make sure PostgreSQL is running and the target database exists, then run:

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
```

Or run both together:

```bash
pnpm db:setup
```

What `db:migrate` + `db:seed` creates:
- Better Auth tables (`user`, `session`, `account`, `verification`)
- All OneCampus core tables including `verification_requests`, `payments`, `hostel_rooms`, `hostel_allocations`, `library_books`, `library_issues`, `mess_meals`, `mess_claims`, `event_registrations`, `exams`, `exam_subjects`, `exam_registrations`, `exam_attendance`
- Default institution with slug `northstar-institute` (`Northstar Institute of Technology`)
- Departments (`CSE`, `ECE`, `ME`, `BIZ`)
- Core campus services (`College Entry`, `Library`, `Computer Lab`, `Hostel`, `Mess`, `Gym`, `Tech Expo`, `Exam Hall`)
- Sample upcoming events, hostel rooms, library books, mess menu, and Spring 2026 exam schedule

---

## 3. Super Admin Setup & Login Flow

1. Start the app:
   ```bash
   pnpm dev
   ```
2. Open `http://localhost:3000/sign-up` and create your administrator account (e.g. `admin@onecampus.test`).
3. While signed in, visit `http://localhost:3000/admin/setup`.
4. Enter the exact token configured in `ONECAMPUS_BOOTSTRAP_TOKEN` and click **Claim administrator access**.
5. You are upgraded to `SUPER_ADMIN` and redirected to `/`.

---

## 4. End-to-End Testing Workflow (Admin -> Student -> Staff)

1. **Admin**:
   - **Students -> Add student**: Register a student with their college email and upload an official JPEG/PNG/WebP photograph. Note the generated Enrollment ID (`NIT-YYYY-NNNN`) and 8-char Verification Code.
   - **Staff & roles -> Add staff**: Create a `SECURITY_GUARD` (or `HOSTEL_WARDEN`, `LIBRARIAN`, `MESS_MANAGER`, `EVENT_COORDINATOR`, `EXAM_ADMIN`, `EXAM_SUPERVISOR`, `ACCOUNTANT`).
   - **Campus services -> New service**: Create a dynamic service and assign verifier roles.
   - **Students -> Manage**: View/update student photo, account link status, and grant/revoke/expire individual service permissions.
2. **Student**:
   - Sign up at `/sign-up` using the college email (auto-links to their student record) or link via Enrollment ID + Verification Code on the pending card.
   - View Digital ID card with official photo and per-service `Active` / `Inactive` / `Expired` status.
   - Complete a demo payment in **Payments** to automatically activate paid services (`Hostel`, `Mess`, `Gym`).
   - Open **Digital ID** (`/student/id`) to generate a 30-second single-use rotating QR.
   - Register for events and download a **PDF Examination Hall Ticket** with embedded QR and photo under **Events & exams**.
3. **Staff**:
   - Sign in as `SECURITY_GUARD` and open `/staff/scan`.
   - Select `College Entry`, scan/paste the student's QR token, inspect their returned official photograph, check visual confirmation, and record `ENTRY`.
   - Scanning again and attempting a duplicate `ENTRY` without an `EXIT` is blocked (`409 Conflict`).
   - Use **Hostel**, **Library**, **Mess**, **Events & exams** (subject-wise exam attendance) with role-scoped staff accounts.

## 5. Automated Checks

```bash
pnpm test
pnpm build
```
