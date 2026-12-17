/* Copyright (c) 2026 Mehmet Emin Sezgin (szgn_emin) <m.e.sezgin04@gmail.com>. Lisans: PolyForm Noncommercial 1.0.0 — Kaynak kod açıktır; yazılı izin olmadan satılamaz, ticari amaçla kullanılamaz veya ücretli bir sisteme dahil edilemez. */
export enum ElementType {
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  SIGNATURE = 'SIGNATURE', // Used for Signature Placeholders
  DROPDOWN = 'DROPDOWN', // Dropdown selection component
  QRCODE = 'QRCODE', // New: QR Code generator
  COMPANY = 'COMPANY', // New: Company selection component linked to global settings
  TCKN = 'TCKN', // New: Masked Identity Number
  CHOICE_BOX = 'CHOICE_BOX' // New: Boolean selection with two distinct positions (Yes/No check)
}

// Extended FontStyle map is now handled in constants.ts via generic strings to allow more flexibility
export enum FontStyle {
  SERIF = 'Playfair Display, serif',
  SANS = 'Inter, sans-serif',
  DECORATIVE = 'Cinzel, serif',
  HANDWRITING = 'Great Vibes, cursive'
}

export interface Position {
  x: number;
  y: number;
}

export interface CanvasElement {
  id: string;
  type: ElementType;
  content: string; // Default text or Placeholder ID or QR Data or Default Value for Choice
  x: number;
  y: number;
  width: number; // Width is now mandatory for resizing
  height: number; // Height is now mandatory
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  fontWeight?: string | number;
  fontStyle?: string; // 'normal' | 'italic'
  textAlign?: 'left' | 'center' | 'right'; // New: Text alignment
  label?: string; // For UI identification (e.g. "Ad Soyad Alanı")
  allowedSignatureIds?: string[]; // IDs of signatures allowed for this specific slot
  options?: string[]; // List of options for Dropdown elements OR Labels for Choice Box [TrueLabel, FalseLabel]
  secondaryX?: number; // X position for the "False/Option 2" box
  secondaryY?: number; // Y position for the "False/Option 2" box
}

export interface CertificateSide {
  id?: string; // New: Unique ID for multi-side support
  name?: string; // New: User-defined name for this version
  bgUrl: string;
  elements: CanvasElement[];
}

export interface BackgroundVariant {
  id: string;
  name: string;
  bgUrl: string;
}

export interface ValidityRule {
  mode: 'hazard_based' | 'fixed_years' | 'none';
  fixedYears?: number;
  azTehlikeliYears?: number;
  tehlikeliYears?: number;
  cokTehlikeliYears?: number;
}

export interface SpecialistUserConfig {
  name: string;
  password?: string;
  phone?: string;
  isActive?: boolean;
}

export interface AuthSession {
  role: 'admin' | 'user';
  name: string;
  token: string;
}

export interface CertificateProject {
  id: string;
  name: string;
  width: number;
  height: number;
  front: CertificateSide;
  back: CertificateSide;
  frontVariants?: BackgroundVariant[]; 
  backVariants?: BackgroundVariant[];  
  selectedFrontId?: string; 
  selectedBackId?: string;  
  createdAt: number;
  filenamePattern?: string; 
  isActive?: boolean; // When false, project is inactive and hidden from the certificate issuance list
  validityRule?: ValidityRule;
}

export interface Company {
  id: string;
  name: string;
  shortName: string;
}

// Keeping this for backward compatibility if needed, though Project replaces it mostly
export interface CertificateTemplate {
  id: string;
  name: string;
  previewUrl: string; 
  bgUrl: string; 
  width: number;
  height: number;
}

export type SignatureCategory = 'doctor' | 'specialist' | 'company';

export interface SavedSignature {
  id: string;
  name: string;
  url: string;
  mappedFolder?: string;
  category?: SignatureCategory;
  captionText?: string;
  captionFontSize?: number;
  captionColor?: string;
  signatureScale?: number;
  signatureOffsetY?: number;
}