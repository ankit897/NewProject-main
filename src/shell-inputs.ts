import type { ComponentType } from 'react';

// Read-only view inputs, not a persisted catalogue or an owner session.
export interface ShellSlot {
  readonly id: string;
  readonly name: string;
  readonly stock: 'Available' | 'Sold out';
  readonly photo: { readonly src: string; readonly alt: string };
}

export interface ShellInputs {
  readonly notice?: string;
  readonly slots: readonly ShellSlot[];
  // Only the loopback practice module supplies a form. It cannot write to a catalogue.
  readonly LocalOwnerForm?: ComponentType;
}
