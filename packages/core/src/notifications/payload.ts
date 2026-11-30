import { z } from "zod";

export const notificationPayloadSchema = z.strictObject({
  title: z.string().min(1),
  message: z.string().min(1),
  href: z
    .string()
    .regex(/^\/app\/[a-zA-Z0-9_/?=&.-]+$/)
    .refine((v) => !v.includes("..") && !v.includes("//")),
});
export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;
export const notificationEmailSchema = z.strictObject({ notificationId: z.uuid() });
