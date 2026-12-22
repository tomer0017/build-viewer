import type { ErrorCode } from '../domain/errors.ts';
import type { VisibilityState } from '../domain/visibility.ts';
import type { DocumentKind, SourceFormat } from '../import/sniff.ts';

export interface ProjectRecord {
  id: string;
  name: string;
  /** Project number found in file names, used to put new files in the right place. */
  code: string | null;
  createdAt: number;
  /** Document ids in the order the person chose. Documents not listed follow by name. */
  order: string[];
}

export type DocumentStatus =
  /** Waiting to be prepared, or interrupted while it was. The original is stored. */
  | 'pending'
  | 'ready'
  | 'failed';

export interface DocumentRecord {
  id: string;
  projectId: string | null;
  kind: DocumentKind;
  format: SourceFormat;
  /** Never changed: it is how people find the file elsewhere. */
  fileName: string;
  displayName: string;
  revision: string | null;
  /** Normalised pieces of the file name that could be marks. */
  tokens: string[];
  size: number;
  hash: string;
  importedAt: number;
  openedAt: number | null;
  favorite: boolean;
  status: DocumentStatus;
  error: ErrorCode | null;
  /** Preparations started and not finished. A file that closes the browser twice is not tried a third time. */
  attempts: number;
  hasThumbnail: boolean;
  pages: number | null;
  elements: number | null;
  application: string | null;
  /** DWG only: the PDF a person chose to show in its place. */
  companionId: string | null;
}

export interface LinkRecord {
  id: string;
  sheetId: string;
  modelId: string;
  /** Mark of the assembly or part, or null for "this drawing goes with this model". */
  mark: string | null;
  /** The person said yes, or said no to a suggestion by name. */
  state: 'confirmed' | 'rejected';
  createdAt: number;
}

export type SectionAxis = 'x' | 'y' | 'z';
export interface SectionState { axis: SectionAxis; /** Metres in 3D space. */ at: number; flipped: boolean }

export interface CameraState {
  position: number[];
  target: number[];
  /** Sideways shift: the point the view turns around need not be in the middle of the screen. */
  offset: number[];
  orthographic: boolean;
  zoom: number;
  /** Metres from top to bottom of the parallel view, before zoom. */
  height: number;
}

export interface ModelView {
  type: 'model';
  camera: CameraState | null;
  visibility: VisibilityState;
  ghost: boolean;
  sections: SectionState[];
  selected: number | null;
}

export interface SheetView {
  type: 'sheet';
  page: number;
  rotation: number;
  /** Zoom relative to "whole page visible", and the page point in the middle of the view. */
  zoom: number;
  centerX: number;
  centerY: number;
}
