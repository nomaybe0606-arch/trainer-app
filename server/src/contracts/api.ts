export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
}

export interface SessionUserDto {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'user' | 'admin';
}

export interface SessionDto {
  user: SessionUserDto;
  accessToken: string;
  expiresAt: string;
}

export interface PageRequest {
  cursor?: string;
  limit?: number;
}

export interface PageResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export type ApiResource =
  | 'auth'
  | 'clients'
  | 'measurements'
  | 'exercises'
  | 'favorites'
  | 'templates'
  | 'workouts'
  | 'history'
  | 'feedback'
  | 'account';
