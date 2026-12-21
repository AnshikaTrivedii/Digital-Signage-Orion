"use client";

import { FormEvent, useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, X } from "lucide-react";
import { API_BASE, ApiError } from "@/lib/api";
import styles from "./landing.module.css";

type DemoModalProps = {
    open: boolean;
    onClose: () => void;
};

type FormState = {
    fullName: string;
    companyName: string;
    businessEmail: string;
    phoneNumber: string;
    numberOfScreens: string;
    message: string;
};

const INITIAL: FormState = {
    fullName: "",
    companyName: "",
    businessEmail: "",
    phoneNumber: "",
    numberOfScreens: "",
    message: "",
};

export function DemoModal({ open, onClose }: DemoModalProps) {
    const formId = useId();
    const [form, setForm] = useState<FormState>(INITIAL);
    const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = "";
        };
    }, [open, onClose]);

    useEffect(() => {
        if (!open) {
            setForm(INITIAL);
            setErrors({});
            setSubmitError(null);
            setSuccess(false);
            setSubmitting(false);
        }
    }, [open]);

    const update = (key: keyof FormState, value: string) => {
        setForm((current) => ({ ...current, [key]: value }));
        if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
        if (submitError) setSubmitError(null);
    };

    const validate = () => {
        const next: Partial<Record<keyof FormState, string>> = {};
        if (form.fullName.trim().length < 2) next.fullName = "Enter your full name";
        if (form.companyName.trim().length < 2) next.companyName = "Enter your company name";
        if (!form.businessEmail.includes("@") || form.businessEmail.trim().length < 5) {
            next.businessEmail = "Enter a valid business email";
        }
        if (form.phoneNumber.trim().replace(/\D/g, "").length < 7) {
            next.phoneNumber = "Enter a valid phone number";
        }
        if (!form.numberOfScreens.trim()) next.numberOfScreens = "Tell us how many screens";
        if (form.message.trim().length < 10) next.message = "Add a short note about your requirements";
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const onSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!validate()) return;
        setSubmitting(true);
        setSubmitError(null);
        try {
            const response = await fetch(`${API_BASE}/api/demo-enquiries`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    fullName: form.fullName.trim(),
                    companyName: form.companyName.trim(),
                    businessEmail: form.businessEmail.trim(),
                    phoneNumber: form.phoneNumber.trim(),
                    numberOfScreens: form.numberOfScreens.trim(),
                    message: form.message.trim(),
                }),
            });
            if (!response.ok) {
                let message = "Unable to submit your request right now";
                try {
                    const payload = (await response.json()) as { message?: string | string[] };
                    if (Array.isArray(payload.message)) message = payload.message.join(", ");
                    else if (typeof payload.message === "string") message = payload.message;
                } catch {
                    // keep default
                }
                throw new ApiError(message, response.status, null);
            }
            setSuccess(true);
        } catch (error) {
            setSubmitError(
                error instanceof ApiError
                    ? error.message
                    : error instanceof Error
                      ? error.message
                      : "Unable to submit your request right now",
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AnimatePresence>
            {open ? (
                <motion.div
                    className={styles.modalOverlay}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                >
                    <motion.div
                        className={styles.modal}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={`${formId}-title`}
                        initial={{ opacity: 0, y: 24, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 16, scale: 0.98 }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <button type="button" className={styles.modalClose} onClick={onClose} aria-label="Close">
                            <X size={18} />
                        </button>

                        {success ? (
                            <div className={styles.modalSuccess}>
                                <CheckCircle2 size={40} />
                                <h3 id={`${formId}-title`}>Request received</h3>
                                <p>Thanks for your interest in Orion Spectra. Our team will reach out shortly.</p>
                                <button type="button" className={styles.btnPrimary} onClick={onClose}>
                                    Close
                                </button>
                            </div>
                        ) : (
                            <>
                                <p className={styles.modalEyebrow}>Book a demo</p>
                                <h3 id={`${formId}-title`} className={styles.modalTitle}>
                                    See Orion Spectra in action
                                </h3>
                                <p className={styles.modalLead}>
                                    Tell us about your LED network and we will schedule a walkthrough of Orion Spectra.
                                </p>

                                <form className={styles.modalForm} onSubmit={onSubmit} noValidate>
                                    <div className={styles.formGrid}>
                                        <Field
                                            id={`${formId}-name`}
                                            label="Full Name"
                                            value={form.fullName}
                                            error={errors.fullName}
                                            onChange={(value) => update("fullName", value)}
                                            autoComplete="name"
                                        />
                                        <Field
                                            id={`${formId}-company`}
                                            label="Company Name"
                                            value={form.companyName}
                                            error={errors.companyName}
                                            onChange={(value) => update("companyName", value)}
                                            autoComplete="organization"
                                        />
                                        <Field
                                            id={`${formId}-email`}
                                            label="Business Email"
                                            type="email"
                                            value={form.businessEmail}
                                            error={errors.businessEmail}
                                            onChange={(value) => update("businessEmail", value)}
                                            autoComplete="email"
                                        />
                                        <Field
                                            id={`${formId}-phone`}
                                            label="Phone Number"
                                            type="tel"
                                            value={form.phoneNumber}
                                            error={errors.phoneNumber}
                                            onChange={(value) => update("phoneNumber", value)}
                                            autoComplete="tel"
                                        />
                                        <Field
                                            id={`${formId}-screens`}
                                            label="Number of Screens"
                                            value={form.numberOfScreens}
                                            error={errors.numberOfScreens}
                                            onChange={(value) => update("numberOfScreens", value)}
                                            placeholder="e.g. 12"
                                            className={styles.fullWidth}
                                        />
                                        <div className={`${styles.field} ${styles.fullWidth}`}>
                                            <label htmlFor={`${formId}-message`}>Requirements / Message</label>
                                            <textarea
                                                id={`${formId}-message`}
                                                rows={4}
                                                value={form.message}
                                                onChange={(event) => update("message", event.target.value)}
                                                placeholder="Share your use case, locations, or timelines"
                                                aria-invalid={Boolean(errors.message)}
                                            />
                                            {errors.message ? <span className={styles.fieldError}>{errors.message}</span> : null}
                                        </div>
                                    </div>

                                    {submitError ? (
                                        <p className={styles.submitError} role="alert">
                                            {submitError}
                                        </p>
                                    ) : null}

                                    <button type="submit" className={styles.btnPrimary} disabled={submitting}>
                                        {submitting ? (
                                            <>
                                                <Loader2 size={16} className={styles.spin} />
                                                Sending…
                                            </>
                                        ) : (
                                            "Submit request"
                                        )}
                                    </button>
                                </form>
                            </>
                        )}
                    </motion.div>
                </motion.div>
            ) : null}
        </AnimatePresence>
    );
}

function Field({
    id,
    label,
    value,
    onChange,
    error,
    type = "text",
    autoComplete,
    placeholder,
    className,
}: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    type?: string;
    autoComplete?: string;
    placeholder?: string;
    className?: string;
}) {
    return (
        <div className={`${styles.field} ${className ?? ""}`}>
            <label htmlFor={id}>{label}</label>
            <input
                id={id}
                type={type}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                autoComplete={autoComplete}
                placeholder={placeholder}
                aria-invalid={Boolean(error)}
            />
            {error ? <span className={styles.fieldError}>{error}</span> : null}
        </div>
    );
}
