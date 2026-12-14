export type Role = 'admin' | 'sub-admin' | 'user';

export type User = {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  therapyType?: string | null;
  createdAt?: string;
};

export type Doctor = {
  id: number;
  name: string;
  therapyType: string;
};

export type Patient = {
  id: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  notes: string | null;
  therapyType?: string | null;
  doctorId?: number | null;
  doctorName?: string | null;
  createdAt?: string;
  patientType?: 'Private' | 'Company' | 'Islamic' | null;
  sessionsAllotted?: number | null;
  sessionCount?: number;
  nextVisit?: string | null;
  reasons?: string[];
};

export type VisitStatus = 'scheduled' | 'completed' | 'cancelled';

export type Reservation = {
  id: number;
  patientId: number;
  patientName: string;
  phone: string | null;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  reason: string | null;
  doctorId?: number | null;
  doctorName?: string | null;
  status: VisitStatus;
  notes: string | null;
  amountPaid?: number | null;
  patientType?: 'Private' | 'Company' | 'Islamic' | null;
  therapyType?: string | null;
  createdByName: string | null;
};

export type IncomeDay = {
  date: string;
  total: number;
  paid: { patientName: string; amount: number; startTime: string; therapyType?: string | null }[];
};

export type IncomeCategory = {
  type: 'Private' | 'Company' | 'Islamic';
  total: number;
  days: IncomeDay[];
};

export type OutcomeCategoryKey = 'salaries' | 'rent' | 'services' | 'equipment';

export type OutcomeItem = {
  id: number;
  label: string;
  amount: number;
  quantity?: number;
  paidPrice?: number;
  staffId?: number | null;
  therapyType?: string | null;
};

export type OutcomeCategory = {
  key: OutcomeCategoryKey;
  label: string;
  total: number;
  items: OutcomeItem[];
};

export type OutcomeMonth = {
  month: string;
  total: number;
  categories: OutcomeCategory[];
};

export type IncomePurchase = {
  id: number;
  date: string;
  pharmacyId: number;
  pharmacyName: string;
  total: number;
  items: { name: string; quantity: number; amount: number }[];
};

export type IncomeMonth = {
  month: string;
  from: string;
  to: string;
  total: number;
  categories: IncomeCategory[];
  purchases: IncomePurchase[];
};

export type DashboardNamedCount = {
  id: number;
  name?: string;
  fullName?: string;
  therapyType?: string | null;
  sessions: number;
};

export type DashboardTherapy = {
  name: string;
  sessions: number;
  completed: number;
  income: number;
  outcome: number;
};

export type DashboardPharmacy = {
  id: number;
  name: string;
  governorate: string;
  village: string;
  lastVisit: string | null;
  visits: number;
  purchases: number;
  spent: number;
};

export type DashboardPurchaseBars = {
  month: string;
  purchases: number;
  pending: number;
  delivered: number;
  paid: number;
};

export type DashboardReport = {
  totalPharmacies: number;
  totalVisits: number;
  visitedPharmacies: number;
  notVisited: number;
  totalPurchases: number;
  totalIncome: number;
  actualIncome?: number;
  purchaseCost?: number;
  marginPercent?: number;
  totalOutcome: number;
  totalEquipment: number;
  equipmentQuantity: number;
  purchaseBars?: {
    previous: DashboardPurchaseBars;
    current: DashboardPurchaseBars;
  };
  pharmacies: DashboardPharmacy[];
  totalSessions?: number;
  completed?: number;
  scheduled?: number;
  cancelled?: number;
  therapies?: DashboardTherapy[];
  therapists?: DashboardNamedCount[];
  patients?: DashboardNamedCount[];
};

export type DocumentRow = {
  id: number;
  name: string;
  description: string | null;
  patientId: number | null;
  patientName: string | null;
  staffId?: number | null;
  staffName?: string | null;
  therapyType?: string | null;
  fileName: string | null;
  mimeType: string | null;
  uploadedById?: number | null;
  uploadedByName: string | null;
  createdDate?: string | null;
  createdAt: string;
};

export type InstrumentImage = {
  id: number;
  fileName: string;
  mimeType: string | null;
};

export type InstrumentInput = {
  name: string;
  summary: string;
  description: string;
  category: string;
  subcategory?: string;
  sizes?: string;
  newArrival?: boolean;
  price: number;
  paidPrice: number;
  quantity: number;
  image?: PickedFile;
  images?: PickedFile[];
};

export type Instrument = {
  id: number;
  category: string;
  subcategory: string;
  sizes: string;
  newArrival: boolean;
  therapyType: string;
  name: string;
  summary: string;
  description: string;
  quantity: number;
  usedFor: string;
  price: number;
  paidPrice: number;
  pricedAt?: string;
  paidAt?: string | null;
  fileName: string | null;
  mimeType: string | null;
  images?: InstrumentImage[];
  hasImage: boolean;
  addedByName: string | null;
  createdAt: string;
};

export type PharmacyInput = {
  name: string;
  email: string;
  phone: string;
  governorate: string;
  village: string;
  mapLocation?: string | null;
  lastVisit?: string | null;
};

export type Pharmacy = {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  governorate: string;
  village: string | null;
  city: string | null;
  address: string | null;
  mapLocation: string | null;
  lastVisit: string | null;
};

export type PharmacyOrderStatus = 'prepared' | 'delivered' | 'paid' | 'cancelled';

export type PharmacyOrderItem = {
  id: number;
  instrumentId?: number | null;
  name: string;
  quantity: number;
  unitPrice: number;
  listPrice: number;
  discountPercent: number;
  lineTotal: number;
};

export type PharmacyVisit = {
  id: number;
  pharmacyId: number;
  pharmacyName: string;
  visitedOn: string;
  visitTime: string;
};

export type PharmacyOrderPayment = {
  id: number;
  amount: number;
  paidOn: string;
  note?: string | null;
};

export type PharmacyOrder = {
  id: number;
  pharmacyId?: number;
  pharmacyName?: string;
  boughtOn: string;
  status: PharmacyOrderStatus;
  items: PharmacyOrderItem[];
  total: number;
  payments?: PharmacyOrderPayment[];
  amountPaid?: number;
  amountDue?: number;
};

export type PickedFile = {
  uri: string;
  name: string;
  mimeType?: string;
  file?: Blob;
};
