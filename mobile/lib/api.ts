import { Platform } from 'react-native';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { DashboardReport, Doctor, DocumentRow, IncomeMonth, Instrument, InstrumentInput, OutcomeCategoryKey, OutcomeMonth, Patient, Pharmacy, PharmacyInput, PharmacyOrder, PharmacyVisit, PickedFile, Reservation, User, VisitStatus } from './types';

const TOKEN_KEY = 'halden.token';

export function serverUrl() {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (Platform.OS === 'web' && configured === '/') return window.location.origin;
  if (configured && configured !== '/') return configured.replace(/\/$/, '');
  if (Platform.OS === 'web') return 'http://127.0.0.1:4000';
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return host ? `http://${host}:4000` : 'http://localhost:4000';
}

let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

export function getToken() {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) return AsyncStorage.setItem(TOKEN_KEY, token);
  return AsyncStorage.removeItem(TOKEN_KEY);
}

function appendInstrumentImage(body: FormData, image: PickedFile) {
  if (Platform.OS === 'web' && image.file) {
    body.append('images', image.file, image.name);
  } else {
    body.append('images', {
      uri: image.uri,
      name: image.name,
      type: image.mimeType || 'image/jpeg',
    } as unknown as Blob);
  }
}

function instrumentBody(input: InstrumentInput) {
  const body = new FormData();
  body.append('name', input.name);
  body.append('summary', input.summary);
  body.append('description', input.description);
  body.append('category', input.category);
  body.append('subcategory', input.subcategory || '');
  body.append('sizes', input.sizes || '');
  body.append('newArrival', input.newArrival === false ? 'false' : 'true');
  body.append('price', String(input.price));
  body.append('paidPrice', String(input.paidPrice));
  body.append('quantity', String(input.quantity));
  const images = input.images?.length ? input.images : input.image ? [input.image] : [];
  for (const image of images) appendInstrumentImage(body, image);
  return body;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${serverUrl()}${path}`, { ...options, headers });
  } catch {
    throw new Error(`Cannot reach the clinic server at ${serverUrl()}.`);
  }

  const raw = await response.text();
  let data: { error?: string } | null = null;
  if (raw) {
    try {
      data = JSON.parse(raw) as { error?: string };
    } catch {
      data = null;
    }
  }

  if (response.status === 401 && token && path !== '/api/auth/login') onUnauthorized?.();
  if (!response.ok) throw new Error(data?.error || 'The request failed.');
  return data as T;
}

export const api = {
  login(email: string, password: string) {
    return request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  me() {
    return request<{ user: User }>('/api/auth/me');
  },
  pharmacies(q: string, governorate: string) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (governorate && governorate !== 'All') params.set('governorate', governorate);
    return request<{ pharmacies: Pharmacy[]; governorates: string[] }>(`/api/pharmacies?${params.toString()}`);
  },
  createPharmacy(body: PharmacyInput) {
    return request<{ pharmacy: Pharmacy }>('/api/pharmacies', { method: 'POST', body: JSON.stringify(body) });
  },
  updatePharmacy(id: number, body: PharmacyInput) {
    return request<{ pharmacy: Pharmacy }>(`/api/pharmacies/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  },
  deletePharmacy(id: number) {
    return request<{ ok: true; pharmacy: { id: number; name: string } }>(`/api/pharmacies/${id}`, { method: 'DELETE' });
  },
  pharmacy(id: number) {
    return request<{ pharmacy: Pharmacy; orders: PharmacyOrder[]; totalSpent: number }>(`/api/pharmacies/${id}`);
  },
  pharmacyVisits(from: string, to: string) {
    const params = new URLSearchParams({ from, to });
    return request<{ visits: PharmacyVisit[] }>(`/api/pharmacies/visits?${params.toString()}`);
  },
  createPharmacyVisit(id: number, body: { visitedOn: string; visitTime: string }) {
    return request<{ visit: PharmacyVisit }>(`/api/pharmacies/${id}/visits`, { method: 'POST', body: JSON.stringify(body) });
  },
  createPharmacyOrder(
    id: number,
    body: { boughtOn: string; items: { instrumentId?: number; name: string; quantity: number; unitPrice: number; listPrice?: number; discountPercent?: number }[] },
  ) {
    return request<{ order: PharmacyOrder }>(`/api/pharmacies/${id}/orders`, { method: 'POST', body: JSON.stringify(body) });
  },
  preparedPharmacyOrders() {
    return request<{ orders: PharmacyOrder[] }>('/api/pharmacies/orders/prepared');
  },
  deliveredPharmacyOrders() {
    return request<{ orders: PharmacyOrder[] }>('/api/pharmacies/orders/delivered');
  },
  /** @deprecated use preparedPharmacyOrders */
  pendingPharmacyOrders() {
    return this.preparedPharmacyOrders();
  },
  /** @deprecated use deliveredPharmacyOrders */
  paidPharmacyOrders() {
    return this.deliveredPharmacyOrders();
  },
  pharmacyOrders(from: string, to: string) {
    const params = new URLSearchParams({ from, to });
    return request<{ orders: PharmacyOrder[] }>(`/api/pharmacies/orders?${params.toString()}`);
  },
  approvePharmacyOrder(id: number) {
    return request<{ order: PharmacyOrder }>(`/api/pharmacies/orders/${id}/approve`, { method: 'POST', body: '{}' });
  },
  finishPharmacyOrder(id: number, body: { paidOn?: string } = {}) {
    return request<{ order: PharmacyOrder }>(`/api/pharmacies/orders/${id}/finish`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  addPharmacyOrderPayment(id: number, body: { amount: number; paidOn: string; note?: string | null }) {
    return request<{ order: PharmacyOrder }>(`/api/pharmacies/orders/${id}/payments`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  cancelPharmacyOrder(id: number) {
    return request<{ order: PharmacyOrder }>(`/api/pharmacies/orders/${id}/cancel`, { method: 'POST', body: '{}' });
  },
  patients(q: string, today: string) {
    const params = new URLSearchParams({ today });
    if (q.trim()) params.set('q', q.trim());
    return request<{ patients: Patient[] }>(`/api/patients?${params.toString()}`);
  },
  createPatient(body: Partial<Patient>) {
    return request<{ patient: Patient }>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patient(id: number) {
    return request<{ patient: Patient }>(`/api/patients/${id}`);
  },
  updatePatient(id: number, body: Partial<Patient>) {
    return request<{ patient: Patient }>(`/api/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deletePatient(id: number) {
    return request<{ ok: true }>(`/api/patients/${id}`, { method: 'DELETE' });
  },
  reservations(query: { date?: string; from?: string; to?: string; patientId?: number; pending?: boolean }) {
    const params = new URLSearchParams();
    if (query.date) params.set('date', query.date);
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    if (query.patientId) params.set('patientId', String(query.patientId));
    if (query.pending) params.set('pending', '1');
    return request<{ reservations: Reservation[] }>(`/api/reservations?${params.toString()}`);
  },
  createReservation(body: Record<string, unknown>) {
    return request<{ reservation: Reservation; overlaps: Reservation[] }>('/api/reservations', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  updateReservation(id: number, body: Partial<Reservation> & { status?: VisitStatus }) {
    return request<{ reservation: Reservation; overlaps: Reservation[] }>(`/api/reservations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deleteReservation(id: number) {
    return request<{ ok: true }>(`/api/reservations/${id}`, { method: 'DELETE' });
  },
  income(month: string) {
    const params = new URLSearchParams({ month });
    return request<IncomeMonth>(`/api/income?${params.toString()}`);
  },
  outcome(month: string) {
    const params = new URLSearchParams({ month });
    return request<OutcomeMonth>(`/api/outcome?${params.toString()}`);
  },
  createOutcome(body: {
    month: string;
    payments: { category: Exclude<OutcomeCategoryKey, 'equipment'>; label?: string; staffId?: number; amount: number }[];
  }) {
    return request<OutcomeMonth>('/api/outcome', { method: 'POST', body: JSON.stringify(body) });
  },
  deleteOutcome(id: number, month: string) {
    const params = new URLSearchParams({ month });
    return request<OutcomeMonth>(`/api/outcome/${id}?${params.toString()}`, { method: 'DELETE' });
  },
  dashboard(month: string) {
    const params = new URLSearchParams({ month });
    return request<DashboardReport>(`/api/dashboard?${params.toString()}`);
  },
  documents(query: { q?: string; patientId?: number; staffId?: number; pharmacyId?: number; archive?: boolean } = {}) {
    const params = new URLSearchParams();
    if (query.q?.trim()) params.set('q', query.q.trim());
    if (query.patientId) params.set('patientId', String(query.patientId));
    if (query.staffId) params.set('staffId', String(query.staffId));
    if (query.pharmacyId) params.set('pharmacyId', String(query.pharmacyId));
    if (query.archive) params.set('archive', '1');
    return request<{ documents: DocumentRow[] }>(`/api/documents?${params.toString()}`);
  },
  documentPeople() {
    return request<{
      patients: { id: number; fullName: string; therapyType: string | null; documents: number }[];
      staff: { id: number; name: string; therapyType: string | null; documents: number }[];
      pharmacies: { id: number; name: string; governorate: string; village: string | null; city: string | null; documents: number }[];
    }>('/api/documents/people');
  },
  generateReport(patientId: number) {
    return request<{ name: string; read: number; skipped: number }>(`/api/patients/${patientId}/report`, { method: 'POST' });
  },
  createDocument(input: { name: string; description?: string; patientId?: number | null; staffId?: number | null; pharmacyId?: number | null; file: PickedFile }) {
    const body = new FormData();
    body.append('name', input.name);
    if (input.description) body.append('description', input.description);
    if (input.patientId) body.append('patientId', String(input.patientId));
    if (input.staffId) body.append('staffId', String(input.staffId));
    if (input.pharmacyId) body.append('pharmacyId', String(input.pharmacyId));
    if (Platform.OS === 'web' && input.file.file) {
      body.append('file', input.file.file);
    } else {
      body.append('file', {
        uri: input.file.uri,
        name: input.file.name,
        type: input.file.mimeType || 'application/octet-stream',
      } as unknown as Blob);
    }
    return request<{ document: DocumentRow }>('/api/documents', { method: 'POST', body });
  },
  deleteDocument(id: number) {
    return request<{ ok: true }>(`/api/documents/${id}`, { method: 'DELETE' });
  },
  doctors(therapy?: string) {
    const params = new URLSearchParams();
    if (therapy) params.set('therapy', therapy);
    const query = params.toString();
    return request<{ doctors: Doctor[] }>(`/api/doctors${query ? `?${query}` : ''}`);
  },
  users() {
    return request<{ users: User[] }>('/api/users');
  },
  createUser(body: { name: string; email: string; password: string; phone: string; role: User['role']; therapyType?: string | null }) {
    return request<{ user: User }>('/api/users', { method: 'POST', body: JSON.stringify(body) });
  },
  updateUser(
    id: number,
    body: { name: string; email: string; password?: string; phone: string; role: User['role']; therapyType?: string | null },
  ) {
    return request<{ user: User }>(`/api/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  },
  deleteUser(id: number) {
    return request<{ ok: true }>(`/api/users/${id}`, { method: 'DELETE' });
  },
  instruments() {
    return request<{ instruments: Instrument[]; categories: string[]; subcategories: string[] }>('/api/instruments');
  },
  instrument(id: number) {
    return request<{ instrument: Instrument }>(`/api/instruments/${id}`);
  },
  createInstrument(input: InstrumentInput) {
    return request<{ instrument: Instrument }>('/api/instruments', { method: 'POST', body: instrumentBody(input) });
  },
  updateInstrument(id: number, input: InstrumentInput) {
    return request<{ instrument: Instrument }>(`/api/instruments/${id}`, { method: 'PATCH', body: instrumentBody(input) });
  },
  deleteInstrumentImage(id: number, imageId: number) {
    return request<{ instrument: Instrument }>(`/api/instruments/${id}/images/${imageId}`, { method: 'DELETE' });
  },
  deleteInstrument(id: number) {
    return request<{ ok: true }>(`/api/instruments/${id}`, { method: 'DELETE' });
  },
  addInstrumentQuantity(id: number, quantity: number) {
    return request<{ instrument: Instrument }>(`/api/instruments/${id}/add-quantity`, {
      method: 'POST',
      body: JSON.stringify({ quantity }),
    });
  },
  settings() {
    return request<{
      settings: { mode: 'before' | 'tomorrow'; reminderHours: number; reminderTime: string };
      choices: number[];
      times: string[];
    }>('/api/settings');
  },
  updateSettings(body: { mode: 'before' | 'tomorrow'; reminderHours: number; reminderTime: string }) {
    return request<{ settings: { mode: 'before' | 'tomorrow'; reminderHours: number; reminderTime: string } }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  therapies() {
    return request<{ therapies: { id: number; name: string }[] }>('/api/settings/therapies');
  },
  createTherapy(name: string) {
    return request<{ therapy: { id: number; name: string }; therapies: { id: number; name: string }[] }>('/api/settings/therapies', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },
};
