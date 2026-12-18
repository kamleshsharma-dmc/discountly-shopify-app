import { useEffect, useRef } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

export default function FeedbackMessage({
  type = "error",
  message,
  onDismiss,
}) {
  const messageRef = useRef(null);
  const isError = type === "error";
  const Icon = isError ? AlertCircle : CheckCircle2;

  useEffect(() => {
    if (!message || !messageRef.current) return;

    messageRef.current.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    messageRef.current.focus({ preventScroll: true });
  }, [message, type]);

  if (!message) return null;

  return (
    <div
      ref={messageRef}
      className={`feedback-message feedback-message--${type}`}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      tabIndex={-1}
    >
      <Icon className="feedback-message__icon" size={20} aria-hidden="true" />
      <p className="feedback-message__text">{message}</p>
      {onDismiss && (
        <button
          type="button"
          className="feedback-message__dismiss"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
