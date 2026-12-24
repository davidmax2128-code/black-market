"use client";

import { Dialog } from "@/components/ui/Dialog";
import { ContactForm } from "@/components/public/ContactForm";
import styles from "./PublicSite.module.css";

export function ContactSupportDialog({
  open,
  subject,
  onClose,
}: {
  open: boolean;
  subject: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Contact support"
      className={styles.dialog}
      overlayClassName={styles.dialogOverlay}
    >
      <div className={styles.dialogContent}>
        <p>
          Tell us what you have in mind. We use your details only to reply to
          your inquiry.
        </p>
        <ContactForm key={subject} initialSubject={subject} />
      </div>
    </Dialog>
  );
}
