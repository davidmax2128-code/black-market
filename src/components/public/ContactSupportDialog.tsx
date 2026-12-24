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
          Contact us directly or send a message. Terms, privacy, and refund
          footer options open an inquiry with the topic prefilled. We use your
          form details only to reply.
        </p>
        <div className={styles.contactChannels}>
          <a href="mailto:noreply.blackmarket.support@gmail.com">
            Email support: noreply.blackmarket.support@gmail.com
          </a>
          <a
            href="https://chat.whatsapp.com/IT1ONiZh6RzFWCZo16HFwA"
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp support group
          </a>
        </div>
        <ContactForm
          key={subject}
          initialSubject={subject}
          subjectLabel="Question or topic"
        />
      </div>
    </Dialog>
  );
}
