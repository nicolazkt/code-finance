import { z } from "zod";
import { emailAddress } from "../config/auth.mts";

export const maxPasswordLength = 256;

export const passwordInput = z
  .string()
  .max(maxPasswordLength)
  .refine((password) => [...password].length >= 15);

export const credentialsInput = z.object({
  email: emailAddress,
  password: passwordInput,
});
