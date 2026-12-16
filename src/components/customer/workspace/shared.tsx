"use client";

import React from "react";
import { ArrowRight } from "lucide-react";
import { EmptyState as UiEmptyState } from "@/components/ui";

export function Panel({
  title,
  action,
  onAction,
  children,
  className = "",
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`customer-panel ${className}`}>
      <header>
        <h2>{title}</h2>
        {action && (
          <button type="button" onClick={onAction}>
            {action} <ArrowRight />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  copy,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  copy: string;
}) {
  return (
    <UiEmptyState
      icon={<Icon />}
      title={title}
      description={copy}
      className="customer-empty-state"
    />
  );
}

export function Field({
  label,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <label className="customer-field">
      <span>{label}</span>
      <input
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => onValueChange?.(event.target.value)}
        {...props}
      />
    </label>
  );
}

export function Textarea({
  label,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="customer-field">
      <span>{label}</span>
      <textarea {...props} />
    </label>
  );
}

export function Checkbox({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="customer-checkbox">
      <input type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  );
}
