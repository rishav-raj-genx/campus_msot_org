// @campus-msot/core/mail: Nodemailer SMTP transport, templates, and token-safe mail logging.
export { MailConfigError, resolveMailConfig, type MailTransportConfig } from "./config";
export {
  createMailer,
  createSmtpTransport,
  getMailer,
  MailDeliveryError,
  sendMail,
  sendPasswordResetEmail,
  sendPasswordResetNotificationEmail,
  sendStudentActivationEmail,
  type CreateMailerOptions,
  type Mailer,
  type SendMailInput,
  type SendMailResult,
} from "./mailer";
export {
  passwordResetNotificationTemplate,
  passwordResetTemplate,
  studentActivationTemplate,
  type MailTemplateContent,
  type PasswordResetNotificationTemplateInput,
  type PasswordResetTemplateInput,
  type StudentActivationTemplateInput,
} from "./templates";
