import type { ContractDocumentKind, SignatureMethod, SignatureParty } from "./enums";
import type { ISODate, ISODateTime, UUID } from "./database";

/** One party as printed on the document (Luật Nhà ở 2023 Đ.163 k1: họ tên, địa chỉ). */
export interface LegalDocParty {
  /** "Bên cho thuê" / "Bên thuê" / "Người ở cùng" */
  role: string;
  fullName: string;
  address: string | null;
  phone: string | null;
  dateOfBirth?: ISODate | null;
  /** Last 4 digits of the CCCD only — the full number is never stored; the paper copy leaves a blank to fill in. */
  idLast4?: string | null;
}

/**
 * Immutable snapshot of a contract document (contract_documents.content). Built by `buildContractDocument` in
 * @smarthost/shared; the database hashes exactly this JSON (sha256 of content::text), so what the renter accepts in the
 * portal and what is printed later are provably the same text.
 */
export interface ContractDocumentContent {
  template: string;
  kind: ContractDocumentKind;
  title: string;
  contractNo: string;
  /** Province of the property ("Hà Nội"), printed as "…, ngày … tháng … năm …". */
  place: string | null;
  issuedOn: ISODate;
  parties: LegalDocParty[];
  sections: Array<{ heading: string; paragraphs: string[] }>;
  legalBasis: string[];
  disclaimer: string;
}

export interface ContractSignatureView {
  id: UUID;
  party: SignatureParty;
  tenantId: UUID | null;
  signerName: string;
  method: SignatureMethod;
  signedAt: ISODateTime;
  documentHash: string;
  evidencePath: string | null;
}

/** A document with its signatures, as the print page and the portal show it. */
export interface ContractDocumentView {
  id: UUID;
  contractId: UUID;
  version: number;
  kind: ContractDocumentKind;
  content: ContractDocumentContent;
  contentHash: string;
  createdAt: ISODateTime;
  signatures: ContractSignatureView[];
  /** owner + primary renter have signed this version */
  fullySigned: boolean;
}
