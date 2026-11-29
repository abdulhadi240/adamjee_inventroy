"use client";

import * as React from "react";
import SelectMenu, { SelectOption } from "@/components/ui/SelectMenu";

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

interface LabeledSelectProps extends SelectProps {
  label: string;
  id: string;
}

type OptionProps = {
  value?: string | number;
  disabled?: boolean;
  children?: React.ReactNode;
};

/** Reads <option> children, looking inside fragments and arrays. */
function collectOptions(children: React.ReactNode): {
  options: SelectOption[];
  placeholder?: string;
} {
  const options: SelectOption[] = [];
  let placeholder: string | undefined;

  const visit = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!React.isValidElement<OptionProps>(child)) return;
      if (child.type === React.Fragment) return visit(child.props.children);
      if (child.type !== "option") return;

      const text = React.Children.toArray(child.props.children).join("");
      const value = String(child.props.value ?? text);
      // <option value="" disabled>Select …</option> is a prompt, not a choice
      if (child.props.disabled && value === "") placeholder = text;
      else if (!child.props.disabled) options.push({ value, label: text });
    });
  };
  visit(children);

  return { options, placeholder };
}

/**
 * Drop-in for a labelled native <select>, written with <option> children, but
 * drawn with the app's own dropdown so every list looks the same.
 */
export default function LabeledSelect({
  label,
  id,
  className = "",
  children,
  name,
  value,
  defaultValue,
  onChange,
  disabled,
}: LabeledSelectProps) {
  const { options, placeholder } = collectOptions(children);

  // Works both controlled (value) and uncontrolled (defaultValue)
  const [inner, setInner] = React.useState(String(defaultValue ?? ""));
  const current = value !== undefined ? String(value) : inner;

  return (
    <SelectMenu
      id={id}
      label={label}
      name={name}
      value={current}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
      className={className}
      searchable={options.length > 8}
      onChange={(next) => {
        setInner(next);
        onChange?.({
          target: { value: next, name: name ?? "" },
        } as React.ChangeEvent<HTMLSelectElement>);
      }}
    />
  );
}
