import { z } from "zod";
import { emailAddress } from "../config/auth.mts";

export const minPasswordLength = 8;
export const maxPasswordLength = 256;

export const passwordInput = z
  .string()
  .max(maxPasswordLength)
  .refine((password) => [...password].length >= minPasswordLength);

export const credentialsInput = z.object({
  email: emailAddress,
  password: passwordInput,
});
