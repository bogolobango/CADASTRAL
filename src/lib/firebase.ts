import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AvmBrief, PropertyAsset } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return signOut(auth);
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 120);
  if (!cleaned || !VALID_ID_REGEX.test(cleaned)) {
    return `id-${Date.now()}`;
  }
  return cleaned;
}

function clampString(val: string, maxLen: number, fallback = 'N/A'): string {
  const trimmed = (val || '').trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function toIsoDate(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export interface UserWorkspaceDoc {
  ownerId: string;
  displayName: string;
  organization: string;
  seededBenchmark: boolean;
}

export async function ensureUserWorkspace(
  uid: string,
  displayName: string
): Promise<UserWorkspaceDoc> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: String(data.ownerId ?? safeUid),
        displayName: String(data.displayName ?? displayName),
        organization: String(data.organization ?? 'Institutional CRE Portfolio'),
        seededBenchmark: Boolean(data.seededBenchmark),
      };
    }

    const payload = {
      ownerId: safeUid,
      displayName: clampString(displayName, 120, 'Portfolio Executive'),
      organization: 'Institutional CRE Portfolio',
      seededBenchmark: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      ownerId: safeUid,
      displayName: payload.displayName,
      organization: payload.organization,
      seededBenchmark: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function buildSanitizedPropertyPayload(uid: string, prop: PropertyAsset) {
  const payload: Record<string, unknown> = {
    ownerId: sanitizeId(uid),
    parcelId: clampString(prop.parcelId, 64, 'PARCEL-000'),
    name: clampString(prop.name, 140, 'Untitled Asset'),
    address: clampString(prop.address, 200, 'Address Pending'),
    jurisdiction: prop.jurisdiction,
    submarket: clampString(prop.submarket, 80, 'Primary Submarket'),
    assetClass: prop.assetClass,
    grossSqFt: clampNumber(prop.grossSqFt, 0, 50_000_000),
    yearBuilt: Math.round(clampNumber(prop.yearBuilt, 0, 2035)),
    assessedValue: clampNumber(prop.assessedValue, 1000, 50_000_000_000),
    priorAssessedValue: clampNumber(prop.priorAssessedValue, 0, 50_000_000_000),
    effectiveTaxRate: clampNumber(prop.effectiveTaxRate, 0.1, 25),
    noi: clampNumber(prop.noi, 0, 5_000_000_000),
    marketCapRate: clampNumber(prop.marketCapRate, 1, 25),
    vacancyRate: clampNumber(prop.vacancyRate, 0, 100),
    expenseRatio: clampNumber(prop.expenseRatio, 0, 100),
    weightIncome: clampNumber(prop.weightIncome, 0, 100),
    weightComps: clampNumber(prop.weightComps, 0, 100),
    weightEquity: clampNumber(prop.weightEquity, 0, 100),
    contingencyFeePct: clampNumber(prop.contingencyFeePct, 0, 60),
    evidenceFee: clampNumber(prop.evidenceFee, 0, 50_000),
    appealStage: prop.appealStage,
    assignedCounsel: (prop.assignedCounsel || '').trim().slice(0, 120),
    filingDeadline: clampString(prop.filingDeadline, 24, '2027-03-01'),
    primaryArgument: (prop.primaryArgument || '').trim().slice(0, 80),
    realizedReduction: clampNumber(prop.realizedReduction, 0, 50_000_000_000),
    compsSummary: (prop.compsSummary || []).slice(0, 12),
    verifiedSales: (prop.verifiedSales || []).slice(0, 12),
  };
  if (typeof prop.billableAssessedValue === 'number' && Number.isFinite(prop.billableAssessedValue)) {
    payload.billableAssessedValue = clampNumber(prop.billableAssessedValue, 0, 50_000_000_000);
  }
  if (typeof prop.nominalTaxRate === 'number' && Number.isFinite(prop.nominalTaxRate)) {
    payload.nominalTaxRate = clampNumber(prop.nominalTaxRate, 0, 50);
  }
  if (prop.localClassCode && prop.localClassCode.trim()) {
    payload.localClassCode = prop.localClassCode.trim().slice(0, 16);
  }
  if (prop.rollStage === 'final' || prop.rollStage === 'tentative') {
    payload.rollStage = prop.rollStage;
  }
  if (prop.taxYear && prop.taxYear.trim()) {
    payload.taxYear = prop.taxYear.trim().slice(0, 10);
  }
  if (prop.dataProvenance) {
    payload.dataProvenance = prop.dataProvenance;
  }
  return payload;
}

export async function loadUserProperties(uid: string): Promise<PropertyAsset[]> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/properties`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'properties'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        parcelId: String(data.parcelId),
        name: String(data.name),
        address: String(data.address),
        jurisdiction: data.jurisdiction,
        submarket: String(data.submarket),
        assetClass: data.assetClass,
        grossSqFt: Number(data.grossSqFt ?? 0),
        yearBuilt: Number(data.yearBuilt ?? 0),
        assessedValue: Number(data.assessedValue),
        priorAssessedValue: Number(data.priorAssessedValue ?? 0),
        billableAssessedValue:
          typeof data.billableAssessedValue === 'number' ? Number(data.billableAssessedValue) : 0,
        nominalTaxRate:
          typeof data.nominalTaxRate === 'number' ? Number(data.nominalTaxRate) : 0,
        effectiveTaxRate: Number(data.effectiveTaxRate),
        localClassCode: typeof data.localClassCode === 'string' ? data.localClassCode : undefined,
        rollStage:
          data.rollStage === 'final' || data.rollStage === 'tentative' ? data.rollStage : undefined,
        taxYear: typeof data.taxYear === 'string' ? data.taxYear : undefined,
        noi: Number(data.noi ?? 0),
        marketCapRate: Number(data.marketCapRate),
        vacancyRate: Number(data.vacancyRate ?? 0),
        expenseRatio: Number(data.expenseRatio ?? 0),
        weightIncome: Number(data.weightIncome),
        weightComps: Number(data.weightComps),
        weightEquity: Number(data.weightEquity),
        contingencyFeePct: Number(data.contingencyFeePct),
        evidenceFee: Number(data.evidenceFee),
        appealStage: data.appealStage,
        assignedCounsel: String(data.assignedCounsel ?? ''),
        filingDeadline: String(data.filingDeadline),
        primaryArgument: String(data.primaryArgument ?? ''),
        realizedReduction: Number(data.realizedReduction ?? 0),
        compsSummary: Array.isArray(data.compsSummary) ? data.compsSummary : [],
        verifiedSales: Array.isArray(data.verifiedSales) ? data.verifiedSales : [],
        dataProvenance: data.dataProvenance ?? undefined,
        createdAt: toIsoDate(data.createdAt),
        updatedAt: toIsoDate(data.updatedAt),
      } as PropertyAsset;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudProperty(uid: string, prop: PropertyAsset): Promise<PropertyAsset> {
  const safeUid = sanitizeId(uid);
  const propId = sanitizeId(prop.id || `prop-${Date.now()}`);
  const path = `users/${safeUid}/properties/${propId}`;
  try {
    const sanitized = buildSanitizedPropertyPayload(safeUid, prop);
    await setDoc(doc(db, 'users', safeUid, 'properties', propId), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...prop,
      ...sanitized,
      id: propId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function seedBenchmarkPortfolioToCloud(
  uid: string,
  properties: PropertyAsset[]
): Promise<PropertyAsset[]> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/properties`;
  try {
    const batch = writeBatch(db);
    const created: PropertyAsset[] = [];

    for (const prop of properties.slice(0, 8)) {
      const propId = sanitizeId(prop.id);
      const sanitized = buildSanitizedPropertyPayload(safeUid, prop);
      batch.set(doc(db, 'users', safeUid, 'properties', propId), {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({
        ...prop,
        ...sanitized,
        id: propId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    batch.update(doc(db, 'users', safeUid), {
      seededBenchmark: true,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudPropertyAvm(
  uid: string,
  propertyId: string,
  updates: {
    noi: number;
    marketCapRate: number;
    vacancyRate: number;
    expenseRatio: number;
    grossSqFt?: number;
    weightIncome: number;
    weightComps: number;
    weightEquity: number;
    primaryArgument: string;
    compsSummary?: PropertyAsset['compsSummary'];
    verifiedSales?: PropertyAsset['verifiedSales'];
    dataProvenance?: PropertyAsset['dataProvenance'];
  }
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safePropId = sanitizeId(propertyId);
  const path = `users/${safeUid}/properties/${safePropId}`;
  try {
    const payload: Record<string, unknown> = {
      noi: clampNumber(updates.noi, 0, 5_000_000_000),
      marketCapRate: clampNumber(updates.marketCapRate, 1, 25),
      vacancyRate: clampNumber(updates.vacancyRate, 0, 100),
      expenseRatio: clampNumber(updates.expenseRatio, 0, 100),
      weightIncome: clampNumber(updates.weightIncome, 0, 100),
      weightComps: clampNumber(updates.weightComps, 0, 100),
      weightEquity: clampNumber(updates.weightEquity, 0, 100),
      primaryArgument: (updates.primaryArgument || '').trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.grossSqFt === 'number') {
      payload.grossSqFt = clampNumber(updates.grossSqFt, 0, 50_000_000);
    }
    if (Array.isArray(updates.compsSummary)) {
      payload.compsSummary = updates.compsSummary.slice(0, 12);
    }
    if (Array.isArray(updates.verifiedSales)) {
      payload.verifiedSales = updates.verifiedSales.slice(0, 12);
    }
    if (updates.dataProvenance) {
      payload.dataProvenance = updates.dataProvenance;
    }
    await updateDoc(doc(db, 'users', safeUid, 'properties', safePropId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudPropertyPipeline(
  uid: string,
  propertyId: string,
  updates: {
    appealStage: PropertyAsset['appealStage'];
    assignedCounsel: string;
    contingencyFeePct: number;
    evidenceFee: number;
    filingDeadline: string;
    primaryArgument: string;
    realizedReduction: number;
  }
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safePropId = sanitizeId(propertyId);
  const path = `users/${safeUid}/properties/${safePropId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'properties', safePropId), {
      appealStage: updates.appealStage,
      assignedCounsel: (updates.assignedCounsel || '').trim().slice(0, 120),
      contingencyFeePct: clampNumber(updates.contingencyFeePct, 0, 60),
      evidenceFee: clampNumber(updates.evidenceFee, 0, 50_000),
      filingDeadline: clampString(updates.filingDeadline, 24, '2027-03-01'),
      primaryArgument: (updates.primaryArgument || '').trim().slice(0, 80),
      realizedReduction: clampNumber(updates.realizedReduction, 0, 50_000_000_000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudProperty(uid: string, propertyId: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safePropId = sanitizeId(propertyId);
  const path = `users/${safeUid}/properties/${safePropId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'properties', safePropId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserBriefs(uid: string): Promise<AvmBrief[]> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/briefs`;
  try {
    const q = query(
      collection(db, 'users', safeUid, 'briefs'),
      where('ownerId', '==', safeUid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        propertyId: String(data.propertyId),
        propertyName: String(data.propertyName),
        jurisdiction: data.jurisdiction,
        modeledAvmValue: Number(data.modeledAvmValue),
        indicatedReduction: Number(data.indicatedReduction),
        estimatedTaxSavings: Number(data.estimatedTaxSavings),
        executiveSummary: String(data.executiveSummary),
        valuationReconciliation: String(data.valuationReconciliation),
        recommendedArgument: String(data.recommendedArgument),
        statutoryCitations: Array.isArray(data.statutoryCitations) ? data.statutoryCitations : [],
        hearingTalkingPoints: Array.isArray(data.hearingTalkingPoints) ? data.hearingTalkingPoints : [],
        riskFlags: Array.isArray(data.riskFlags) ? data.riskFlags : [],
        createdAt: toIsoDate(data.createdAt),
      } as AvmBrief;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudAvmBrief(uid: string, brief: AvmBrief): Promise<AvmBrief> {
  const safeUid = sanitizeId(uid);
  const briefId = sanitizeId(brief.id || `brief-${Date.now()}`);
  const path = `users/${safeUid}/briefs/${briefId}`;
  try {
    const payload = {
      ownerId: safeUid,
      propertyId: sanitizeId(brief.propertyId),
      propertyName: clampString(brief.propertyName, 140, 'Property'),
      jurisdiction: brief.jurisdiction,
      modeledAvmValue: clampNumber(brief.modeledAvmValue, 0, 50_000_000_000),
      indicatedReduction: clampNumber(brief.indicatedReduction, 0, 50_000_000_000),
      estimatedTaxSavings: clampNumber(brief.estimatedTaxSavings, 0, 5_000_000_000),
      executiveSummary: clampString(brief.executiveSummary, 3000),
      valuationReconciliation: clampString(brief.valuationReconciliation, 3000),
      recommendedArgument: clampString(brief.recommendedArgument, 1200),
      statutoryCitations: (brief.statutoryCitations || []).slice(0, 10).map((s) => s.slice(0, 400)),
      hearingTalkingPoints: (brief.hearingTalkingPoints || []).slice(0, 10).map((s) => s.slice(0, 400)),
      riskFlags: (brief.riskFlags || []).slice(0, 10).map((s) => s.slice(0, 400)),
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', safeUid, 'briefs', briefId), payload);
    return {
      ...brief,
      ...payload,
      id: briefId,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
