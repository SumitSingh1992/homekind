import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

export type AppUser = {
  id: string;
  phone: string;
  email: string | null;
  emailVerifiedAt: string | null;
  name: string | null;
  role: 'CUSTOMER' | 'OWNER' | 'ADMIN';
  phoneVerifiedAt: string | null;
};
export type ApiListing = {
  id: string;
  ownerId: string;
  kind: 'Rent' | 'Sale';
  propertyType: string;
  title: string;
  description?: string;
  city: string;
  locality: string;
  price: string;
  priceLabel: string;
  areaSqft: number;
  areaType: string;
  beds: number;
  baths: number;
  balconies: number;
  area: string;
  plotAreaSqft?: number | null;
  floorNumber?: number | null;
  totalFloors?: number | null;
  propertyAge?: string | null;
  ownershipType?: string | null;
  facing?: string | null;
  overlooking?: string | null;
  flooring?: string | null;
  furnishing?: string | null;
  parkingSpaces?: number;
  securityDeposit?: string | null;
  maintenance?: string | null;
  availableFrom?: string | null;
  leaseMonths?: number | null;
  tenantPreference?: string | null;
  amenities?: string[];
  tag: string;
  updated: string;
  image: string | null;
  imageUrls: string[];
  videoUrls: string[];
  detailsUnlocked: boolean;
  advertiser?: {
    id: string;
    name: string | null;
    phone: string;
    email: string | null;
    role: AppUser['role'];
  };
  viewCount?: number;
  status: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'REJECTED';
  rejectionReason?: string | null;
};
export type ApiEnquiry = { id: string; message: string; createdAt: string; listing: ApiListing };
export type PhoneVerificationResult =
  | { accountExists: true; token: string; user: AppUser }
  | {
      accountExists: true;
      emailVerificationRequired: true;
      emailVerificationToken: string;
      user: AppUser;
    }
  | { accountExists: false; registrationToken: string };
export type SignupResult = {
  emailVerificationRequired: true;
  emailVerificationToken: string;
  email: string;
};
export type AccessPlan = {
  code: 'CUSTOMER_QUARTERLY' | 'CUSTOMER_HALFYEARLY' | 'OWNER_QUARTERLY' | 'OWNER_HALFYEARLY';
  label: string;
  amount: number;
  currency: 'INR';
  period: 'quarter' | 'half-year';
};
export type AccessStatus = {
  active: boolean;
  ownerListingActive: boolean;
  plans: AccessPlan[];
  access: {
    billingType: 'one_time' | 'legacy_subscription';
    status: string;
    planCode: AccessPlan['code'];
    currentPeriodEndsAt: string | null;
    cancelAtPeriodEnd?: boolean;
  } | null;
};
export type RazorpayOrder = {
  orderId: string;
  keyId: string;
  amount: number;
  currency: 'INR';
  name: string;
  description: string;
  prefill: {
    name?: string;
    email?: string;
    contact?: string;
  };
};
export type RazorpayPaymentResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
export type CloudinaryUploadSignature = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
  resourceType: 'image' | 'video';
};

const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
let token: string | null = null;
type CloudinaryUploadResult = {
  secure_url?: string;
  error?: { message?: string };
};

function getCloudinarySecureUrl(body: string, status: number, mediaType: string) {
  let result: CloudinaryUploadResult | null = null;
  try {
    result = JSON.parse(body) as CloudinaryUploadResult;
  } catch {
    // Use the HTTP status when the provider did not return JSON.
  }
  if (status < 200 || status >= 300 || !result?.secure_url) {
    throw new Error(result?.error?.message || `${mediaType} upload failed (${status})`);
  }
  return result.secure_url;
}

export const setToken = (value: string | null) => {
  token = value;
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}

export const api = {
  url: API_URL,
  requestCode: (phone: string) =>
    request<{ message: string; expiresInSeconds: number }>('/api/auth/request-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyCode: (body: { phone: string; code: string }) =>
    request<PhoneVerificationResult>('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  completeSignup: (
    registrationToken: string,
    body: {
      name: string;
      email: string;
      role: 'CUSTOMER' | 'OWNER';
    },
  ) =>
    request<SignupResult>('/api/auth/signup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${registrationToken}` },
      body: JSON.stringify(body),
    }),
  requestEmailCode: (verificationToken: string, email: string) =>
    request<{ message: string; expiresInSeconds: number }>('/api/auth/email/request-code', {
      method: 'POST',
      headers: { Authorization: `Bearer ${verificationToken}` },
      body: JSON.stringify({ email }),
    }),
  verifyEmailCode: (verificationToken: string, code: string) =>
    request<{ token: string; user: AppUser }>('/api/auth/email/verify-code', {
      method: 'POST',
      headers: { Authorization: `Bearer ${verificationToken}` },
      body: JSON.stringify({ code }),
    }),
  getUploadSignature: (resourceType: 'image' | 'video') =>
    request<CloudinaryUploadSignature>('/api/uploads/signature', {
      method: 'POST',
      body: JSON.stringify({ resourceType }),
    }),
  uploadListingImage: async (
    uploadSignature: CloudinaryUploadSignature,
    image: { base64: string; mimeType: string },
  ) => {
    const body = new FormData();
    body.append('file', `data:${image.mimeType};base64,${image.base64}`);
    body.append('api_key', uploadSignature.apiKey);
    body.append('timestamp', String(uploadSignature.timestamp));
    body.append('folder', uploadSignature.folder);
    body.append('signature', uploadSignature.signature);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${uploadSignature.cloudName}/${uploadSignature.resourceType}/upload`,
      { method: 'POST', body },
    );
    return {
      secureUrl: getCloudinarySecureUrl(await response.text(), response.status, 'Image'),
    };
  },
  uploadListingVideo: async (
    uploadSignature: CloudinaryUploadSignature,
    video: { uri: string; fileName: string; mimeType: string; file?: File },
  ) => {
    const uploadUrl = `https://api.cloudinary.com/v1_1/${uploadSignature.cloudName}/video/upload`;
    const parameters = {
      api_key: uploadSignature.apiKey,
      timestamp: String(uploadSignature.timestamp),
      folder: uploadSignature.folder,
      signature: uploadSignature.signature,
    };
    if (Platform.OS === 'web') {
      if (!video.file) throw new Error('The selected video file is not available in the browser.');
      const body = new FormData();
      body.append('file', video.file, video.fileName);
      Object.entries(parameters).forEach(([key, value]) => body.append(key, value));
      const response = await fetch(uploadUrl, { method: 'POST', body });
      return {
        secureUrl: getCloudinarySecureUrl(await response.text(), response.status, 'Video'),
      };
    }

    const response = await FileSystem.uploadAsync(uploadUrl, video.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: video.mimeType,
      parameters,
    });
    return {
      secureUrl: getCloudinarySecureUrl(response.body, response.status, 'Video'),
    };
  },
  me: () => request<{ user: AppUser }>('/api/me'),
  updateMe: (body: Partial<Pick<AppUser, 'name' | 'role'>>) =>
    request<{ user: AppUser }>('/api/me', { method: 'PATCH', body: JSON.stringify(body) }),
  listings: (args: { kind?: 'Rent' | 'Sale'; city?: string; locality?: string }) => {
    const query = new URLSearchParams();
    if (args.kind) query.set('kind', args.kind);
    if (args.city) query.set('city', args.city);
    if (args.locality) query.set('locality', args.locality);
    return request<{ listings: ApiListing[]; count: number }>(`/api/listings?${query.toString()}`);
  },
  listing: (id: string) => request<{ listing: ApiListing }>(`/api/listings/${id}`),
  myListings: () => request<{ listings: ApiListing[] }>('/api/me/listings'),
  saved: () => request<{ listings: ApiListing[] }>('/api/me/saved'),
  save: (id: string) => request(`/api/me/saved/${id}`, { method: 'PUT' }),
  unsave: (id: string) => request(`/api/me/saved/${id}`, { method: 'DELETE' }),
  createListing: (body: Record<string, unknown>) =>
    request<{ listing: ApiListing; message: string }>('/api/listings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateListing: (id: string, body: Record<string, unknown>) =>
    request<{ listing: ApiListing }>(`/api/listings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteListing: (id: string) =>
    request<{ ok: boolean }>(`/api/listings/${id}`, { method: 'DELETE' }),
  enquiry: (id: string, message: string) =>
    request(`/api/listings/${id}/enquiries`, { method: 'POST', body: JSON.stringify({ message }) }),
  enquiries: () => request<{ enquiries: ApiEnquiry[] }>('/api/me/enquiries'),
  access: () => request<AccessStatus>('/api/me/access'),
  createAccessOrder: (planCode: AccessPlan['code']) =>
    request<RazorpayOrder>('/api/me/access/orders', {
      method: 'POST',
      body: JSON.stringify({ planCode }),
    }),
  verifyAccessPayment: (payment: RazorpayPaymentResult) =>
    request<{ active: boolean; currentPeriodEndsAt: string }>('/api/me/access/verify', {
      method: 'POST',
      body: JSON.stringify(payment),
    }),
  cancelLegacySubscription: () =>
    request<{
      subscription: {
        status: string;
        planCode: AccessPlan['code'];
        cancelAtPeriodEnd: boolean;
        currentPeriodEndsAt: string | null;
      };
    }>('/api/me/subscription/cancel', { method: 'POST' }),
};
