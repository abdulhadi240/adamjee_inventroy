"use client";

import { useEffect, useState, useTransition } from "react";
import { Landmark, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { confirmDialog, notify } from "@/components/ui/Dialog";
import {
  createBankAccount,
  deleteBankAccount,
  getBankAccounts,
} from "@/lib/actions/banks";
import { BankAccount } from "@/lib/types";

/** Add and remove the bank accounts offered when taking a payment. */
export function BankAccountsSettings() {
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let stale = false;
    getBankAccounts()
      .then((data) => {
        if (!stale) setBanks(data);
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, []);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isPending) return;
    startTransition(async () => {
      const result = await createBankAccount(name);
      if (result.success && result.data) {
        const added = result.data;
        setBanks((prev) =>
          [...prev, added].sort((a, b) => a.name.localeCompare(b.name))
        );
        setName("");
      } else {
        notify(result.message);
      }
    });
  };

  const remove = async (bank: BankAccount) => {
    const ok = await confirmDialog(
      `Remove "${bank.name}"? Payments already recorded keep the name.`,
      { confirmLabel: "Remove", danger: true }
    );
    if (!ok) return;
    startTransition(async () => {
      const result = await deleteBankAccount(bank.id);
      if (result.success) {
        setBanks((prev) => prev.filter((b) => b.id !== bank.id));
      } else {
        notify(result.message);
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1">
          <label htmlFor="bank_account_name" className="field-label">
            Bank account name
          </label>
          <input
            id="bank_account_name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Meezan Bank"
            className="field"
          />
        </div>
        <Button type="submit" disabled={!name.trim() || isPending}>
          <Plus className="size-4" />
          Add
        </Button>
      </form>

      {loading ? (
        <div className="skeleton h-10" />
      ) : banks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
          No bank accounts yet. Add the ones you receive payments into.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {banks.map((bank) => (
            <li
              key={bank.id}
              className="flex items-center justify-between gap-3 px-3.5 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-navy-50 text-navy-600">
                  <Landmark className="size-4" />
                </span>
                <span className="truncate text-sm font-medium text-ink">
                  {bank.name}
                </span>
              </span>
              <button
                type="button"
                onClick={() => remove(bank)}
                disabled={isPending}
                aria-label={`Remove ${bank.name}`}
                className="grid size-8 cursor-pointer place-items-center rounded-full text-muted transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:pointer-events-none disabled:opacity-30"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
