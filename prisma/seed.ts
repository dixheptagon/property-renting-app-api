import { PrismaClient } from '@prisma/client';
import type {
  BookingStatus,
  ImageStatus,
  Prisma,
  PropertyCategory,
  PropertyStatus,
  RateAdjustmentType,
  UserRole,
} from '@prisma/client';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ quiet: true });

// Supabase's transaction pooler (PgBouncer) rejects reused prepared statements
// unless Prisma is told to disable them. Appending `pgbouncer=true` keeps the
// seed script reliable when DATABASE_URL points at the pooled connection.
function getSeedDatabaseUrl(): string | undefined {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;

  try {
    const url = new URL(rawUrl);
    if (!url.searchParams.has('pgbouncer')) {
      url.searchParams.set('pgbouncer', 'true');
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

const prisma = new PrismaClient({
  datasourceUrl: getSeedDatabaseUrl(),
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_DATA_DIR = path.join(__dirname, 'seed-data');

const PAYMENT_PROOF_URL =
  'https://res.cloudinary.com/demo/image/upload/sample.jpg';
const PAID_BOOKING_STATUSES = new Set<BookingStatus>([
  'processing',
  'confirmed',
  'completed',
]);
const VALID_BOOKING_STATUSES = new Set<BookingStatus>([
  'pending_payment',
  'processing',
  'confirmed',
  'cancelled',
  'completed',
]);
const VALID_PROPERTY_CATEGORIES = new Set<PropertyCategory>([
  'house',
  'apartment',
  'hotel',
  'villa',
  'room',
]);
const VALID_PROPERTY_STATUSES = new Set<PropertyStatus>([
  'draft',
  'active',
  'deleted',
]);
const VALID_IMAGE_STATUSES = new Set<ImageStatus>([
  'temp',
  'draft',
  'active',
  'deleted',
]);
const VALID_RATE_ADJUSTMENT_TYPES = new Set<RateAdjustmentType>([
  'percentage',
  'nominal',
]);

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const NOW = new Date();

function getJakartaTodayUtc(now: Date): Date {
  const shifted = new Date(now.getTime() + 7 * HOUR_MS);
  return new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ),
  );
}

const TODAY = getJakartaTodayUtc(NOW);

const dateFromOffset = (days: number): Date =>
  new Date(TODAY.getTime() + days * DAY_MS);

const daysAgo = (days: number): Date =>
  new Date(NOW.getTime() - days * DAY_MS);

const hoursFromNow = (hours: number): Date =>
  new Date(NOW.getTime() + hours * HOUR_MS);

// --- Seed data types ---

type SeedUser = {
  uid: string;
  email: string;
  password?: string | null;
  is_verified?: boolean;
  first_name: string;
  last_name?: string | null;
  display_name?: string | null;
  role: UserRole;
  image?: string | null;
};

type SeedTenantProfile = {
  tenant_uid: string;
  balance?: number;
  contact: string;
  government_id_type: string;
  government_id_path: string;
  address: string;
  city: string;
  country: string;
  verified?: boolean;
  verified_at?: string | null;
  banned?: boolean;
};

type SeedProperty = {
  uid: string;
  tenant_uid: string;
  category: PropertyCategory;
  title: string;
  description: string;
  address: string;
  city: string;
  country: string;
  postal_code: string;
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  map_url?: string | null;
  amenities?: string[] | null;
  custom_amenities?: string[] | null;
  rules?: string[] | null;
  custom_rules?: string[] | null;
  base_price: number;
  status: PropertyStatus;
};

type SeedPropertyImage = {
  property_uid: string;
  url: string;
  is_main: boolean;
  order_index: number;
  status?: ImageStatus;
};

type SeedRoom = {
  uid: string;
  property_uid: string;
  name: string;
  description: string;
  base_price: number;
  max_guest: number;
  bedrooms: number;
  bathrooms: number;
  beds: number;
  highlight?: string[] | null;
  custom_highlight?: string[] | null;
  total_units: number;
};

type SeedRoomImage = {
  room_uid: string;
  url: string;
  is_main: boolean;
  order_index: number;
  status?: ImageStatus;
};

type SeedPeakSeasonRate = {
  property_uid: string;
  room_uid?: string | null;
  start_offset_days: number;
  end_offset_days: number;
  adjustment_type: RateAdjustmentType;
  adjustment_value: number;
};

type SeedRoomUnavailability = {
  property_uid: string;
  room_uid: string;
  start_offset_days: number;
  end_offset_days: number;
  reason?: string | null;
};

type SeedBooking = {
  uid: string;
  user_uid: string;
  room_uid: string;
  property_uid: string;
  check_in_offset_days: number;
  check_out_offset_days: number;
  created_days_ago: number;
  status: BookingStatus;
  fullname: string;
  email: string;
  phone_number: string;
  payment_method?: string | null;
  payment_proof?: string | null;
  transaction_id?: string | null;
  payment_deadline_hours_from_now?: number;
  cancellation_reason?: string | null;
};

type SeedReview = {
  booking_uid: string;
  user_uid: string;
  property_uid: string;
  rating: number;
  comment: string;
  reply?: string | null;
  is_public?: boolean;
  created_after_checkout_days?: number;
};

type SeedWishlist = {
  user_uid: string;
  property_uid: string;
};

type ResolvedPeakRate = {
  property_uid: string;
  room_uid: string | null;
  start_offset_days: number;
  end_offset_days: number;
  start_date: Date;
  end_date: Date;
  adjustment_type: RateAdjustmentType;
  adjustment_value: number;
};

type ResolvedBooking = {
  seed: SeedBooking;
  checkIn: Date;
  checkOut: Date;
  createdAt: Date;
  totalPrice: number;
  paymentDeadline: Date;
  paidAt: Date | null;
  paymentMethod: string | null;
  paymentProof: string | null;
  transactionId: string | null;
};

// --- Helpers ---

function loadJson<T>(filename: string): T[] {
  const filePath = path.join(SEED_DATA_DIR, filename);
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T[];
}

function assert(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) {
    throw new Error(`Seed validation failed: ${message}`);
  }
}

function assertUnique<T>(
  items: T[],
  getKey: (item: T) => string,
  label: string,
): void {
  const seen = new Set<string>();
  for (const item of items) {
    const key = getKey(item);
    assert(key.length > 0, `${label} must not be empty`);
    assert(!seen.has(key), `duplicate ${label}: ${key}`);
    seen.add(key);
  }
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\//.test(value);
}

function calculateBookingTotal(
  roomBasePrice: number,
  propertyUid: string,
  checkIn: Date,
  checkOut: Date,
  peakRates: ResolvedPeakRate[],
): number {
  const propertyRates = peakRates.filter(
    (rate) => rate.property_uid === propertyUid,
  );
  let total = 0;
  const cursor = new Date(checkIn.getTime());

  while (cursor < checkOut) {
    let nightlyPrice = roomBasePrice;
    const rate = propertyRates.find(
      (item) => cursor >= item.start_date && cursor <= item.end_date,
    );

    if (rate) {
      if (rate.adjustment_type === 'nominal') {
        nightlyPrice = rate.adjustment_value;
      } else if (rate.adjustment_type === 'percentage') {
        nightlyPrice =
          roomBasePrice + (roomBasePrice * rate.adjustment_value) / 100;
      }
    }

    total += nightlyPrice;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return Math.round((total + Number.EPSILON) * 100) / 100;
}

// --- Database reset (opt-in via --reset) ---

async function resetDemoTables(tx: Prisma.TransactionClient): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Refusing to run --reset when NODE_ENV=production. Reset is intended for demo/development databases only.',
    );
  }

  await tx.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Wishlist",
      "Review",
      "Booking",
      "PeakSeasonRate",
      "RoomUnavailability",
      "RoomImage",
      "Room",
      "PropertyImage",
      "Property",
      "TenantProfile",
      "UserProvider",
      "EmailVerification",
      "User"
    RESTART IDENTITY CASCADE
  `);
}

// --- Main seeding ---

async function main(): Promise<void> {
  const shouldReset = process.argv.includes('--reset');

  // 1. Load all seed data
  const users = loadJson<SeedUser>('user.json');
  const tenantProfiles = loadJson<SeedTenantProfile>('tenant_profile.json');
  const properties = loadJson<SeedProperty>('property.json');
  const propertyImages = loadJson<SeedPropertyImage>('property_image.json');
  const rooms = loadJson<SeedRoom>('room.json');
  const roomImages = loadJson<SeedRoomImage>('room_image.json');
  const bookings = loadJson<SeedBooking>('booking.json');
  const unavailabilities = loadJson<SeedRoomUnavailability>(
    'room_unavailability.json',
  );
  const peakRates = loadJson<SeedPeakSeasonRate>('peak_season_rate.json');
  const reviews = loadJson<SeedReview>('review.json');
  const wishlists = loadJson<SeedWishlist>('wishlist.json');

  // 2. Validate relationships, uniqueness, and value constraints before touching the database
  assert(users.length > 0, 'user.json must not be empty');
  assertUnique(users, (u) => u.uid, 'user.uid');
  assertUnique(users, (u) => u.email.toLowerCase(), 'user.email');
  assertUnique(
    users
      .map((u) => u.display_name)
      .filter((name): name is string => Boolean(name)),
    (name) => name.toLowerCase(),
    'user.display_name',
  );

  const userSeedByUid = new Map(users.map((user) => [user.uid, user]));

  for (const user of users) {
    assert(
      user.role === 'guest' || user.role === 'tenant',
      `user ${user.uid} has invalid role ${user.role}`,
    );
    assert(Boolean(user.first_name), `user ${user.uid} is missing first_name`);
  }

  assertUnique(
    tenantProfiles,
    (profile) => profile.tenant_uid,
    'tenant_profile.tenant_uid',
  );

  for (const profile of tenantProfiles) {
    const user = userSeedByUid.get(profile.tenant_uid);
    assert(
      Boolean(user),
      `tenant profile references unknown user ${profile.tenant_uid}`,
    );
    assert(
      user!.role === 'tenant',
      `tenant profile user ${profile.tenant_uid} must have role tenant`,
    );
    assert(
      profile.contact.length <= 20,
      `tenant profile ${profile.tenant_uid} contact exceeds 20 characters`,
    );
    assert(
      Boolean(
        profile.government_id_type &&
          profile.government_id_path &&
          profile.address &&
          profile.city &&
          profile.country,
      ),
      `tenant profile ${profile.tenant_uid} has missing required fields`,
    );
  }

  assertUnique(properties, (property) => property.uid, 'property.uid');

  const propertySeedByUid = new Map(
    properties.map((property) => [property.uid, property]),
  );

  for (const property of properties) {
    const tenant = userSeedByUid.get(property.tenant_uid);
    assert(
      Boolean(tenant) && tenant!.role === 'tenant',
      `property ${property.uid} references invalid tenant ${property.tenant_uid}`,
    );
    assert(
      VALID_PROPERTY_CATEGORIES.has(property.category),
      `property ${property.uid} has invalid category ${property.category}`,
    );
    assert(
      VALID_PROPERTY_STATUSES.has(property.status),
      `property ${property.uid} has invalid status ${property.status}`,
    );
    assert(
      Array.isArray(property.amenities) && Array.isArray(property.rules),
      `property ${property.uid} amenities and rules must be arrays`,
    );
    assert(
      property.custom_amenities == null ||
        Array.isArray(property.custom_amenities),
      `property ${property.uid} custom_amenities must be an array`,
    );
    assert(
      property.custom_rules == null || Array.isArray(property.custom_rules),
      `property ${property.uid} custom_rules must be an array`,
    );
    assert(
      Number.isFinite(Number(property.base_price)) &&
        Number(property.base_price) >= 0,
      `property ${property.uid} has invalid base_price`,
    );
  }

  assertUnique(rooms, (room) => room.uid, 'room.uid');

  const roomSeedByUid = new Map(rooms.map((room) => [room.uid, room]));
  const roomsByPropertyUid = new Map<string, SeedRoom[]>();

  for (const room of rooms) {
    assert(
      propertySeedByUid.has(room.property_uid),
      `room ${room.uid} references unknown property ${room.property_uid}`,
    );
    assert(
      Array.isArray(room.highlight) && Array.isArray(room.custom_highlight),
      `room ${room.uid} highlight and custom_highlight must be arrays`,
    );
    assert(
      Number.isFinite(Number(room.base_price)) && Number(room.base_price) >= 0,
      `room ${room.uid} has invalid base_price`,
    );
    assert(
      Number.isInteger(room.total_units) && room.total_units >= 1,
      `room ${room.uid} total_units must be at least 1`,
    );
    assert(
      room.max_guest >= 1 && room.bedrooms >= 0 && room.bathrooms >= 0,
      `room ${room.uid} has invalid capacity values`,
    );

    const list = roomsByPropertyUid.get(room.property_uid) ?? [];
    list.push(room);
    roomsByPropertyUid.set(room.property_uid, list);
  }

  for (const property of properties) {
    const propertyRooms = roomsByPropertyUid.get(property.uid) ?? [];
    assert(
      propertyRooms.length > 0,
      `property ${property.uid} must have at least one room`,
    );
    const minRoomPrice = Math.min(
      ...propertyRooms.map((room) => Number(room.base_price)),
    );
    assert(
      Number(property.base_price) === minRoomPrice,
      `property ${property.uid} base_price (${property.base_price}) must equal its cheapest room price (${minRoomPrice})`,
    );
  }

  const propertyImageGroups = new Map<string, SeedPropertyImage[]>();
  for (const image of propertyImages) {
    assert(
      propertySeedByUid.has(image.property_uid),
      `property image references unknown property ${image.property_uid}`,
    );
    assert(
      isHttpUrl(image.url),
      `property image for ${image.property_uid} must use an http(s) URL`,
    );
    assert(
      Number.isInteger(image.order_index) && image.order_index >= 0,
      `property image for ${image.property_uid} has invalid order_index`,
    );
    const status = image.status ?? 'active';
    assert(
      VALID_IMAGE_STATUSES.has(status),
      `property image for ${image.property_uid} has invalid status ${status}`,
    );
    const group = propertyImageGroups.get(image.property_uid) ?? [];
    group.push(image);
    propertyImageGroups.set(image.property_uid, group);
  }

  for (const property of properties) {
    const images = propertyImageGroups.get(property.uid) ?? [];
    assert(
      images.length > 0,
      `property ${property.uid} must have at least one image`,
    );
    assert(
      images.filter((image) => image.is_main).length === 1,
      `property ${property.uid} must have exactly one main image`,
    );
    assert(
      new Set(images.map((image) => image.order_index)).size === images.length,
      `property ${property.uid} has duplicate image order_index values`,
    );
    assert(
      images.find((image) => image.is_main)!.order_index === 0,
      `property ${property.uid} main image must have order_index 0`,
    );
  }

  const roomImageGroups = new Map<string, SeedRoomImage[]>();
  for (const image of roomImages) {
    assert(
      roomSeedByUid.has(image.room_uid),
      `room image references unknown room ${image.room_uid}`,
    );
    assert(
      isHttpUrl(image.url),
      `room image for ${image.room_uid} must use an http(s) URL`,
    );
    assert(
      Number.isInteger(image.order_index) && image.order_index >= 0,
      `room image for ${image.room_uid} has invalid order_index`,
    );
    const status = image.status ?? 'active';
    assert(
      VALID_IMAGE_STATUSES.has(status),
      `room image for ${image.room_uid} has invalid status ${status}`,
    );
    const group = roomImageGroups.get(image.room_uid) ?? [];
    group.push(image);
    roomImageGroups.set(image.room_uid, group);
  }

  for (const room of rooms) {
    const images = roomImageGroups.get(room.uid) ?? [];
    assert(images.length > 0, `room ${room.uid} must have at least one image`);
    assert(
      images.filter((image) => image.is_main).length === 1,
      `room ${room.uid} must have exactly one main image`,
    );
    assert(
      new Set(images.map((image) => image.order_index)).size === images.length,
      `room ${room.uid} has duplicate image order_index values`,
    );
    assert(
      images.find((image) => image.is_main)!.order_index === 0,
      `room ${room.uid} main image must have order_index 0`,
    );
  }

  const resolvedPeakRates: ResolvedPeakRate[] = peakRates.map((rate) => {
    assert(
      propertySeedByUid.has(rate.property_uid),
      `peak season rate references unknown property ${rate.property_uid}`,
    );
    if (rate.room_uid != null) {
      const room = roomSeedByUid.get(rate.room_uid);
      assert(Boolean(room), `peak season rate references unknown room ${rate.room_uid}`);
      assert(
        room!.property_uid === rate.property_uid,
        `peak season rate room ${rate.room_uid} does not belong to property ${rate.property_uid}`,
      );
    }
    assert(
      rate.start_offset_days < rate.end_offset_days,
      `peak season rate for ${rate.property_uid} must end after it starts`,
    );
    assert(
      VALID_RATE_ADJUSTMENT_TYPES.has(rate.adjustment_type),
      `peak season rate for ${rate.property_uid} has invalid adjustment_type`,
    );
    assert(
      Number.isFinite(Number(rate.adjustment_value)) &&
        Number(rate.adjustment_value) > 0,
      `peak season rate for ${rate.property_uid} has invalid adjustment_value`,
    );

    return {
      ...rate,
      room_uid: rate.room_uid ?? null,
      adjustment_value: Number(rate.adjustment_value),
      start_date: dateFromOffset(rate.start_offset_days),
      end_date: dateFromOffset(rate.end_offset_days),
    };
  });

  for (const property of properties) {
    const rates = resolvedPeakRates.filter(
      (rate) => rate.property_uid === property.uid,
    );
    for (let i = 0; i < rates.length; i += 1) {
      for (let j = i + 1; j < rates.length; j += 1) {
        const overlaps =
          rates[i].start_offset_days <= rates[j].end_offset_days &&
          rates[j].start_offset_days <= rates[i].end_offset_days;
        assert(
          !overlaps,
          `property ${property.uid} has overlapping peak season rates`,
        );
      }
    }
  }

  const resolvedBookings: ResolvedBooking[] = bookings.map((booking) => {
    const user = userSeedByUid.get(booking.user_uid);
    const room = roomSeedByUid.get(booking.room_uid);
    const property = propertySeedByUid.get(booking.property_uid);

    assert(
      Boolean(user) && user!.role === 'guest',
      `booking ${booking.uid} must reference a guest user`,
    );
    assert(
      Boolean(room) && Boolean(property),
      `booking ${booking.uid} references unknown room or property`,
    );
    assert(
      room!.property_uid === property!.uid,
      `booking ${booking.uid} room ${booking.room_uid} does not belong to property ${booking.property_uid}`,
    );
    assert(
      VALID_BOOKING_STATUSES.has(booking.status),
      `booking ${booking.uid} has invalid status ${booking.status}`,
    );
    assert(
      booking.check_in_offset_days < booking.check_out_offset_days,
      `booking ${booking.uid} check_out must be after check_in`,
    );
    assert(
      booking.created_days_ago >= 0,
      `booking ${booking.uid} created_days_ago must be >= 0`,
    );
    assert(
      booking.phone_number.length <= 20,
      `booking ${booking.uid} phone_number exceeds 20 characters`,
    );
    if (booking.status === 'cancelled') {
      assert(
        Boolean(booking.cancellation_reason),
        `booking ${booking.uid} is cancelled but has no cancellation_reason`,
      );
    }

    const checkIn = dateFromOffset(booking.check_in_offset_days);
    const checkOut = dateFromOffset(booking.check_out_offset_days);
    const createdAt = daysAgo(booking.created_days_ago);
    assert(
      createdAt.getTime() < checkIn.getTime(),
      `booking ${booking.uid} created_at must be before check_in_date`,
    );

    const isPaid = PAID_BOOKING_STATUSES.has(booking.status);
    const isPending = booking.status === 'pending_payment';
    const paymentDeadline = isPending
      ? hoursFromNow(booking.payment_deadline_hours_from_now ?? 48)
      : new Date(createdAt.getTime() + 2 * HOUR_MS);
    const paidAt = isPaid
      ? new Date(createdAt.getTime() + HOUR_MS)
      : null;
    const paymentMethod = isPaid
      ? (booking.payment_method ?? 'bank_transfer')
      : null;
    const paymentProof = isPaid
      ? (booking.payment_proof ?? PAYMENT_PROOF_URL)
      : null;
    const transactionId = isPaid
      ? (booking.transaction_id ?? `TXN-${booking.uid.toUpperCase()}`)
      : isPending
        ? `SNAP-${booking.uid.toUpperCase()}`
        : null;

    return {
      seed: booking,
      checkIn,
      checkOut,
      createdAt,
      totalPrice: calculateBookingTotal(
        Number(room!.base_price),
        booking.property_uid,
        checkIn,
        checkOut,
        resolvedPeakRates,
      ),
      paymentDeadline,
      paidAt,
      paymentMethod,
      paymentProof,
      transactionId,
    };
  });

  assertUnique(bookings, (booking) => booking.uid, 'booking.uid');
  const bookingSeedByUid = new Map(
    bookings.map((booking) => [booking.uid, booking]),
  );
  const resolvedBookingByUid = new Map(
    resolvedBookings.map((booking) => [booking.seed.uid, booking]),
  );

  // Ensure active seeded bookings never exceed a room's total units
  const activeBookings = bookings.filter(
    (booking) =>
      booking.status !== 'cancelled' && booking.status !== 'completed',
  );
  for (const booking of activeBookings) {
    const room = roomSeedByUid.get(booking.room_uid)!;
    const bookedOnCheckIn = activeBookings.filter((other) => {
      if (other.room_uid !== booking.room_uid) return false;
      return (
        other.check_in_offset_days <= booking.check_in_offset_days &&
        booking.check_in_offset_days < other.check_out_offset_days
      );
    }).length;
    assert(
      bookedOnCheckIn <= room.total_units,
      `room ${booking.room_uid} is overbooked on day offset ${booking.check_in_offset_days}`,
    );
  }

  for (const unavailable of unavailabilities) {
    const property = propertySeedByUid.get(unavailable.property_uid);
    const room = roomSeedByUid.get(unavailable.room_uid);
    assert(
      Boolean(property) && Boolean(room),
      `room unavailability references unknown property or room`,
    );
    assert(
      room!.property_uid === unavailable.property_uid,
      `room unavailability room ${unavailable.room_uid} does not belong to property ${unavailable.property_uid}`,
    );
    assert(
      unavailable.start_offset_days < unavailable.end_offset_days,
      `room unavailability for ${unavailable.room_uid} must end after it starts`,
    );

    for (const booking of activeBookings) {
      if (booking.room_uid !== unavailable.room_uid) continue;
      const overlaps =
        unavailable.start_offset_days < booking.check_out_offset_days &&
        booking.check_in_offset_days < unavailable.end_offset_days;
      assert(
        !overlaps,
        `room unavailability for ${unavailable.room_uid} overlaps active booking ${booking.uid}`,
      );
    }
  }

  assertUnique(reviews, (review) => review.booking_uid, 'review.booking_uid');

  for (const review of reviews) {
    const booking = bookingSeedByUid.get(review.booking_uid);
    assert(Boolean(booking), `review references unknown booking ${review.booking_uid}`);
    assert(
      booking!.status === 'completed',
      `review booking ${review.booking_uid} must be completed`,
    );
    assert(
      review.user_uid === booking!.user_uid,
      `review user ${review.user_uid} does not match booking ${review.booking_uid}`,
    );
    assert(
      review.property_uid === booking!.property_uid,
      `review property ${review.property_uid} does not match booking ${review.booking_uid}`,
    );
    assert(
      Number(review.rating) >= 1 && Number(review.rating) <= 5,
      `review for booking ${review.booking_uid} rating must be between 1 and 5`,
    );
    assert(
      typeof review.comment === 'string' && review.comment.trim().length > 0,
      `review for booking ${review.booking_uid} must have a comment`,
    );
  }

  assertUnique(
    wishlists,
    (wishlist) => `${wishlist.user_uid}::${wishlist.property_uid}`,
    'wishlist pair',
  );

  for (const wishlist of wishlists) {
    assert(
      userSeedByUid.has(wishlist.user_uid),
      `wishlist references unknown user ${wishlist.user_uid}`,
    );
    assert(
      propertySeedByUid.has(wishlist.property_uid),
      `wishlist references unknown property ${wishlist.property_uid}`,
    );
  }

  // 3. Hash passwords before opening the transaction
  const hashedPasswords = new Map<string, string | null>();
  for (const user of users) {
    hashedPasswords.set(
      user.uid,
      user.password ? await bcrypt.hash(user.password, 10) : null,
    );
  }

  console.log(
    `Seed mode: ${shouldReset ? 'RESET (all app tables truncated)' : 'UPSERT (existing seeded records updated)'}`,
  );
  console.log(
    `Anchor date (Asia/Jakarta): ${TODAY.toISOString().slice(0, 10)}`,
  );

  // 4. Write everything in a single transaction
  await prisma.$transaction(
    async (tx) => {
      if (shouldReset) {
        await resetDemoTables(tx);
      }

      // Users
      const userIdsByUid = new Map<string, number>();
      for (const user of users) {
        const data = {
          email: user.email,
          password: hashedPasswords.get(user.uid) ?? null,
          is_verified: user.is_verified ?? true,
          first_name: user.first_name,
          last_name: user.last_name ?? null,
          display_name: user.display_name ?? null,
          role: user.role,
          image: user.image ?? null,
        };
        const saved = await tx.user.upsert({
          where: { uid: user.uid },
          update: data,
          create: { uid: user.uid, ...data },
        });
        userIdsByUid.set(user.uid, saved.id);
      }

      // Tenant profiles
      const tenantProfileUserIds = new Set<number>();
      for (const profile of tenantProfiles) {
        const userId = userIdsByUid.get(profile.tenant_uid);
        assert(Boolean(userId), `missing user id for ${profile.tenant_uid}`);
        assert(
          !tenantProfileUserIds.has(userId!),
          `duplicate tenant profile for ${profile.tenant_uid}`,
        );
        tenantProfileUserIds.add(userId!);

        const verified = profile.verified ?? false;
        const data = {
          balance: profile.balance ?? 0,
          contact: profile.contact,
          government_id_type: profile.government_id_type,
          government_id_path: profile.government_id_path,
          address: profile.address,
          city: profile.city,
          country: profile.country,
          verified,
          verified_at: verified
            ? profile.verified_at
              ? new Date(profile.verified_at)
              : new Date()
            : null,
          banned: profile.banned ?? false,
        };
        await tx.tenantProfile.upsert({
          where: { user_id: userId! },
          update: data,
          create: { user_id: userId!, ...data },
        });
      }

      // Properties
      const propertyIdsByUid = new Map<string, number>();
      for (const property of properties) {
        const userId = userIdsByUid.get(property.tenant_uid);
        assert(Boolean(userId), `missing user id for ${property.tenant_uid}`);

        const data = {
          user_id: userId!,
          category: property.category,
          title: property.title,
          description: property.description,
          address: property.address,
          city: property.city,
          country: property.country,
          postal_code: property.postal_code,
          latitude: property.latitude ?? null,
          longitude: property.longitude ?? null,
          place_id: property.place_id ?? null,
          map_url: property.map_url ?? null,
          amenities: (property.amenities ??
            []) as Prisma.InputJsonValue,
          custom_amenities: (property.custom_amenities ??
            []) as Prisma.InputJsonValue,
          rules: (property.rules ?? []) as Prisma.InputJsonValue,
          custom_rules: (property.custom_rules ??
            []) as Prisma.InputJsonValue,
          base_price: property.base_price,
          status: property.status,
        };
        const saved = await tx.property.upsert({
          where: { uid: property.uid },
          update: data,
          create: {
            uid: property.uid,
            ...data,
            rating_avg: null,
            rating_count: 0,
          },
        });
        propertyIdsByUid.set(property.uid, saved.id);
      }

      const seededPropertyIds = [...propertyIdsByUid.values()];

      // Property images (replace images attached to seeded properties)
      await tx.propertyImage.deleteMany({
        where: { property_id: { in: seededPropertyIds } },
      });
      if (propertyImages.length > 0) {
        await tx.propertyImage.createMany({
          data: propertyImages.map((image) => ({
            property_id: propertyIdsByUid.get(image.property_uid)!,
            url: image.url,
            is_main: image.is_main,
            order_index: image.order_index,
            public_id: null,
            temp_group_id: null,
            status: image.status ?? 'active',
          })),
        });
      }

      // Rooms
      const roomIdsByUid = new Map<string, number>();
      for (const room of rooms) {
        const propertyId = propertyIdsByUid.get(room.property_uid);
        assert(Boolean(propertyId), `missing property id for ${room.property_uid}`);

        const data = {
          property_id: propertyId!,
          name: room.name,
          description: room.description,
          base_price: room.base_price,
          max_guest: room.max_guest,
          bedrooms: room.bedrooms,
          bathrooms: room.bathrooms,
          beds: room.beds,
          highlight: (room.highlight ?? []) as Prisma.InputJsonValue,
          custom_highlight: (room.custom_highlight ??
            []) as Prisma.InputJsonValue,
          total_units: room.total_units,
        };
        const saved = await tx.room.upsert({
          where: { uid: room.uid },
          update: data,
          create: { uid: room.uid, ...data },
        });
        roomIdsByUid.set(room.uid, saved.id);
      }

      const seededRoomIds = [...roomIdsByUid.values()];

      // Room images (replace images attached to seeded rooms)
      await tx.roomImage.deleteMany({
        where: { room_id: { in: seededRoomIds } },
      });
      if (roomImages.length > 0) {
        await tx.roomImage.createMany({
          data: roomImages.map((image) => ({
            room_id: roomIdsByUid.get(image.room_uid)!,
            url: image.url,
            is_main: image.is_main,
            order_index: image.order_index,
            public_id: null,
            temp_group_id: null,
            status: image.status ?? 'active',
          })),
        });
      }

      // Peak season rates (replace rates attached to seeded properties)
      await tx.peakSeasonRate.deleteMany({
        where: { property_id: { in: seededPropertyIds } },
      });
      if (resolvedPeakRates.length > 0) {
        await tx.peakSeasonRate.createMany({
          data: resolvedPeakRates.map((rate) => ({
            property_id: propertyIdsByUid.get(rate.property_uid)!,
            room_id: rate.room_uid
              ? roomIdsByUid.get(rate.room_uid)!
              : null,
            start_date: rate.start_date,
            end_date: rate.end_date,
            adjustment_type: rate.adjustment_type,
            adjustment_value: rate.adjustment_value,
          })),
        });
      }

      // Room unavailabilities (replace entries attached to seeded properties)
      await tx.roomUnavailability.deleteMany({
        where: { property_id: { in: seededPropertyIds } },
      });
      if (unavailabilities.length > 0) {
        await tx.roomUnavailability.createMany({
          data: unavailabilities.map((unavailable) => ({
            property_id: propertyIdsByUid.get(unavailable.property_uid)!,
            room_id: roomIdsByUid.get(unavailable.room_uid)!,
            booking_id: null,
            start_date: dateFromOffset(unavailable.start_offset_days),
            end_date: dateFromOffset(unavailable.end_offset_days),
            reason: unavailable.reason ?? null,
          })),
        });
      }

      // Bookings
      const bookingIdsByUid = new Map<string, number>();
      for (const resolved of resolvedBookings) {
        const booking = resolved.seed;
        const data = {
          user_id: userIdsByUid.get(booking.user_uid)!,
          room_id: roomIdsByUid.get(booking.room_uid)!,
          property_id: propertyIdsByUid.get(booking.property_uid)!,
          check_in_date: resolved.checkIn,
          check_out_date: resolved.checkOut,
          fullname: booking.fullname,
          email: booking.email,
          phone_number: booking.phone_number,
          total_price: resolved.totalPrice,
          status: booking.status,
          payment_method: resolved.paymentMethod,
          payment_proof: resolved.paymentProof,
          transaction_id: resolved.transactionId,
          payment_deadline: resolved.paymentDeadline,
          paid_at: resolved.paidAt,
          cancellation_reason: booking.cancellation_reason ?? null,
          created_at: resolved.createdAt,
        };
        const saved = await tx.booking.upsert({
          where: { uid: booking.uid },
          update: data,
          create: { uid: booking.uid, ...data },
        });
        bookingIdsByUid.set(booking.uid, saved.id);
      }

      const seededBookingIds = [...bookingIdsByUid.values()];

      // Reviews (replace reviews attached to seeded bookings)
      await tx.review.deleteMany({
        where: { booking_id: { in: seededBookingIds } },
      });
      if (reviews.length > 0) {
        await tx.review.createMany({
          data: reviews.map((review) => {
            const resolved = resolvedBookingByUid.get(review.booking_uid)!;
            const createdAt = new Date(
              resolved.checkOut.getTime() +
                (review.created_after_checkout_days ?? 1) * DAY_MS +
                12 * HOUR_MS,
            );
            const updatedAt = review.reply
              ? new Date(createdAt.getTime() + 6 * HOUR_MS)
              : createdAt;

            return {
              booking_id: bookingIdsByUid.get(review.booking_uid)!,
              user_id: userIdsByUid.get(review.user_uid)!,
              property_id: propertyIdsByUid.get(review.property_uid)!,
              rating: review.rating,
              comment: review.comment,
              reply: review.reply ?? null,
              is_public: review.is_public ?? true,
              created_at: createdAt,
              updated_at: updatedAt,
            };
          }),
        });
      }

      // Wishlists
      for (const wishlist of wishlists) {
        const userId = userIdsByUid.get(wishlist.user_uid)!;
        const propertyId = propertyIdsByUid.get(wishlist.property_uid)!;
        await tx.wishlist.upsert({
          where: {
            user_id_property_id: {
              user_id: userId,
              property_id: propertyId,
            },
          },
          update: {},
          create: {
            user_id: userId,
            property_id: propertyId,
          },
        });
      }

      // Recalculate stored rating aggregates from public, non-deleted reviews
      for (const property of properties) {
        const propertyId = propertyIdsByUid.get(property.uid)!;
        const publicReviews = await tx.review.findMany({
          where: {
            property_id: propertyId,
            is_public: true,
            deleted_at: null,
          },
          select: { rating: true },
        });
        const ratingCount = publicReviews.length;
        const ratingAvg =
          ratingCount > 0
            ? Number(
                (
                  publicReviews.reduce(
                    (sum, review) => sum + Number(review.rating),
                    0,
                  ) / ratingCount
                ).toFixed(1),
              )
            : null;

        await tx.property.update({
          where: { id: propertyId },
          data: {
            rating_avg: ratingAvg,
            rating_count: ratingCount,
          },
        });
      }
    },
    {
      maxWait: 10_000,
      timeout: 120_000,
    },
  );

  console.log('Seeding completed successfully!');
  console.log(`  Users: ${users.length}`);
  console.log(`  Tenant profiles: ${tenantProfiles.length}`);
  console.log(`  Properties: ${properties.length}`);
  console.log(`  Property images: ${propertyImages.length}`);
  console.log(`  Rooms: ${rooms.length}`);
  console.log(`  Room images: ${roomImages.length}`);
  console.log(`  Bookings: ${bookings.length}`);
  console.log(`  Room unavailabilities: ${unavailabilities.length}`);
  console.log(`  Peak season rates: ${resolvedPeakRates.length}`);
  console.log(`  Reviews: ${reviews.length}`);
  console.log(`  Wishlists: ${wishlists.length}`);
  console.log('');
  console.log('Demo accounts:');
  console.log('  Guest : john.doe@example.com / guest123');
  console.log('  Tenant: alice.brown@example.com / tenant123');
  console.log('  (All guests use "guest123"; all tenants use "tenant123".)');
}

main()
  .catch((error) => {
    console.error('Seeding error:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
