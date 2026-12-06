'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  CUSTOM_COMPANY_OPTION,
  filterUncreatedPresets,
  INDIA_PRODUCT_COMPANIES,
  INDIA_SERVICE_COMPANIES,
  PRESET_COMPANY_PREFIX,
} from '@/lib/company-presets';
import { Company } from '@/lib/types';

export interface CompanySelectFieldProps {
  selectId: string;
  customInputId: string;
  savedCompanies: Company[];
  selectedValue?: string;
  selectProps: React.SelectHTMLAttributes<HTMLSelectElement> & {
    ref?: React.Ref<HTMLSelectElement>;
  };
  customInputProps: React.InputHTMLAttributes<HTMLInputElement> & {
    ref?: React.Ref<HTMLInputElement>;
  };
  customError?: string;
}

export function CompanySelectField({
  selectId,
  customInputId,
  savedCompanies,
  selectedValue,
  selectProps,
  customInputProps,
  customError,
}: CompanySelectFieldProps) {
  const productPresets = React.useMemo(
    () => filterUncreatedPresets(INDIA_PRODUCT_COMPANIES, savedCompanies),
    [savedCompanies],
  );
  const servicePresets = React.useMemo(
    () => filterUncreatedPresets(INDIA_SERVICE_COMPANIES, savedCompanies),
    [savedCompanies],
  );

  return (
    <div className="space-y-1.5">
      <Label htmlFor={selectId}>Company</Label>
      <Select id={selectId} {...selectProps}>
        <option value="">No company linked</option>
        {savedCompanies.length > 0 ? (
          <optgroup label="Your Saved Companies">
            {savedCompanies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {productPresets.length > 0 ? (
          <optgroup label="India — Product Based">
            {productPresets.map((preset) => (
              <option
                key={preset.name}
                value={`${PRESET_COMPANY_PREFIX}${preset.name}`}
              >
                {preset.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        {servicePresets.length > 0 ? (
          <optgroup label="India — Service Based">
            {servicePresets.map((preset) => (
              <option
                key={preset.name}
                value={`${PRESET_COMPANY_PREFIX}${preset.name}`}
              >
                {preset.name}
              </option>
            ))}
          </optgroup>
        ) : null}
        <option value={CUSTOM_COMPANY_OPTION}>Other (Type manually)...</option>
      </Select>
      {selectedValue === CUSTOM_COMPANY_OPTION ? (
        <div className="space-y-1 pt-1">
          <Input
            id={customInputId}
            placeholder="Enter company name manually"
            maxLength={160}
            aria-label="Custom Company Name"
            {...customInputProps}
          />
          {customError ? (
            <p className="text-xs text-rose-600">{customError}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
