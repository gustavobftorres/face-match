export interface FaceSearchMatch {
  file_id: string;
  file_name: string;
  confidence: number;
  download_url?: string;
  thumbnail_url?: string;
}

export interface SearchResponse {
  folder_id: string;
  total_photos: number;
  matches: FaceSearchMatch[];
  review: FaceSearchMatch[];
  elapsed_ms: number;
}

export interface AuthState {
  accessToken: string | null;
  isAuthenticated: boolean;
  userEmail: string | null;
  expiresAt: number | null;
}
