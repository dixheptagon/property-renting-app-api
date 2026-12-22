# Database Seeding Documentation

This document explains the demo seeding setup for the Property Renting App API database using Prisma ORM and PostgreSQL.

## Overview

The seeding system populates the database with realistic demo data for development and presentations. Seed definitions live as JSON files in `prisma/seed-data/`, and `prisma/seed.ts` validates, resolves dates/prices, and writes the data.

## File Structure

```
prisma/
├── seed.ts                    # Main seeding script
└── seed-data/
    ├── user.json              # 10 users (5 guests, 5 tenants) with avatars
    ├── tenant_profile.json    # Verified tenant profiles
    ├── property.json          # 15 active properties
    ├── property_image.json    # 75 active property images (5 per property)
    ├── room.json              # 31 rooms (3 rooms for property-1-2, 2 for each other property)
    ├── room_image.json        # 62 active room images (2 per room)
    ├── booking.json           # 29 bookings across every booking status
    ├── room_unavailability.json
    ├── peak_season_rate.json
    ├── review.json
    ├── wishlist.json
    └── assets/                # Optional local demo images (not used by the default seed)
```

Property and room images use curated `images.unsplash.com` URLs, which are already allowed by the frontend's `next/image` configuration.

## Demo Accounts

| Role   | Email                     | Password    |
| ------ | ------------------------- | ----------- |
| Guest  | `john.doe@example.com`    | `guest123`  |
| Tenant | `alice.brown@example.com` | `tenant123` |

- All 5 guests (`guest-1` … `guest-5`) use password `guest123`.
- All 5 tenants (`tenant-1` … `tenant-5`) use password `tenant123`.
- Passwords are hashed with bcrypt (10 salt rounds) at seed time.

Demo guest `guest-1` has bookings in every state (`pending_payment`, `processing`, `confirmed`, `completed` with review, `completed` awaiting review, and `cancelled`).

## Seed Contents

### Users & Tenant Profiles

- 5 guests and 5 tenants with display names, avatars, and verified emails.
- 5 verified, unbanned tenant profiles with Indonesian contact details.

### Properties, Images & Rooms

- 15 active properties (3 per tenant) across Jakarta, Surabaya, Bandung, Yogyakarta, and Medan, covering all 5 categories.
- `amenities`, `rules`, `highlight`, and `custom_highlight` use the canonical keys expected by the frontend (for example `wifi`, `free_parking`, `no_smoking`, `large_bed`, `private_bathroom`).
- `custom_amenities`, `custom_rules`, and `custom_highlight` are always arrays.
- `Property.base_price` always matches the cheapest room price.
- Some room types have `total_units > 1` so multi-unit availability and occupancy can be demonstrated.
- Every property has 5 active images and every room has 2 active images. The main image has `is_main: true` and `order_index: 0`.

### Bookings, Reviews & Availability

- 29 bookings covering all statuses: 17 completed (15 reviewed + 2 awaiting review), 4 confirmed, 3 processing, 2 pending payment, 3 cancelled.
- Dates are **relative to the moment the seed runs**:
  - Completed bookings are in the past.
  - Confirmed/processing/pending bookings are in the future (one confirmed booking is currently staying for occupancy demos).
  - Pending payment deadlines are set 48 hours ahead so the auto-cancel cron job does not cancel them immediately.
  - No confirmed/processing booking checks in "tomorrow", avoiding demo reminder emails.
- Booking `total_price` is calculated from the room's nightly rate and any applicable peak-season rate (percentage or nominal).
- Paid statuses (`processing`, `confirmed`, `completed`) receive `payment_method`, `payment_proof`, `transaction_id`, and `paid_at`; unpaid/cancelled rows keep those fields null.
- 6 peak-season rates (current/future windows, percentage and nominal, property-level and room-level).
- 5 future room unavailability blocks that do not overlap active bookings.
- 15 reviews (one per reviewed completed booking) with several tenant replies; stored `Property.rating_avg` and `Property.rating_count` are recalculated from public reviews after seeding.
- 15 wishlists across all guests.

## Validation

Before writing anything, `seed.ts` validates:

- Required fields and enum values.
- Unique UIDs, emails, display names, and wishlist pairs.
- Cross-references between users, tenant profiles, properties, rooms, images, bookings, reviews, rates, and unavailabilities.
- That each property's `base_price` equals its cheapest room price.
- That each property/room has exactly one main image at `order_index: 0`.
- That booking dates are ordered, rooms belong to their booking property, and reviews match completed bookings.
- That active bookings do not exceed room `total_units` and unavailabilities do not overlap active bookings.
- That peak-season date ranges on the same property do not overlap.

## Running the Seeder

Ensure `.env` contains valid `DATABASE_URL` and `SUPABASE_DIRECT_URL` values.

```bash
# Upsert seeded records (safe to run repeatedly; preserves non-seed data)
npm run seed

# Or via Prisma CLI
npx prisma db seed
```

### Clean demo reset (opt-in)

To wipe all application tables and reseed from scratch with fresh IDs and relative dates:

```bash
npm run seed:reset
```

`--reset` truncates `User`, `TenantProfile`, `Property`, `Room`, `Booking`, `Review`, `Wishlist`, and related tables with `RESTART IDENTITY CASCADE`.

> **Warning:** `--reset` deletes all existing application data, including non-seed records. It refuses to run when `NODE_ENV=production`. Use it only against a dedicated demo/development database.

## Re-run Behavior

- **Default (`npm run seed`)**: upserts users, tenant profiles, properties, rooms, bookings, and wishlists; replaces images, peak-season rates, unavailabilities, and reviews attached to seeded properties/rooms/bookings. Non-seed records are preserved.
- **Reset (`npm run seed:reset`)**: truncates application tables inside a transaction, resets sequences, then inserts everything fresh.

## Notes

- Node.js 24 runs `prisma/seed.ts` directly via native TypeScript stripping; no `ts-node` is required.
- The seed client automatically adds `pgbouncer=true` to its `DATABASE_URL` connection, which avoids prepared-statement errors through Supabase's transaction pooler.
- All monetary values are in IDR.
- Relative dates are anchored to today's date in Asia/Jakarta (UTC+7); date-only columns are stored at UTC midnight.
- Image and payment proof URLs require internet access during demos.
- The optional `prisma/seed-data/assets/` AVIF files are not referenced by the default seed.
