import type { SessionDto, SessionUserDto } from '../contracts/api.js';

export interface PasswordCredentials {
  email: string;
  password: string;
}

export interface RegistrationInput extends PasswordCredentials {
  firstName: string;
  lastName: string;
}

export interface AuthenticatedPrincipal {
  userId: string;
  sessionId: string;
}

export interface AuthService {
  register(input: RegistrationInput): Promise<SessionDto>;
  signIn(input: PasswordCredentials): Promise<SessionDto>;
  refresh(refreshToken: string): Promise<SessionDto>;
  signOut(principal: AuthenticatedPrincipal): Promise<void>;
  currentUser(principal: AuthenticatedPrincipal): Promise<SessionUserDto>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<void>;
}
