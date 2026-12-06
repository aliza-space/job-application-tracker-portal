'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  APPLICATION_OUTCOMES,
  APPLICATION_STAGES,
  ApplicationOutcomeType,
  ApplicationStageType,
} from '@tracker/shared';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { CompanySelectField } from '@/components/companies/company-select-field';
import {
  useCreateApplication,
  useUpdateApplication,
} from '@/lib/hooks/use-applications';
import { useCompanies, useCreateCompany } from '@/lib/hooks/use-companies';
import {
  CUSTOM_COMPANY_OPTION,
  resolveSelectedCompanyId,
} from '@/lib/company-presets';
import { Application } from '@/lib/types';
import { STAGE_LABELS } from '@/lib/utils';

const applicationFormSchema = z
  .object({
    roleTitle: z.string().trim().min(1, 'Role title is required.').max(200),
    companyId: z.string().optional(),
    customCompanyName: z.string().trim().max(160).optional(),
    jobUrl: z
      .string()
      .trim()
      .refine(
        (val) => !val || /^https?:\/\/.+/.test(val),
        'URL must start with http:// or https://',
      )
      .optional(),
    location: z.string().trim().max(160).optional(),
    salaryMin: z.string().optional(),
    salaryMax: z.string().optional(),
    currency: z.string().trim().max(10).optional(),
    stage: z.enum(APPLICATION_STAGES).optional(),
    outcome: z.enum(APPLICATION_OUTCOMES).optional(),
    appliedAt: z.string().optional(),
    description: z.string().max(5000).optional(),
  })
  .refine(
    (data) => {
      const min = data.salaryMin ? Number(data.salaryMin) : null;
      const max = data.salaryMax ? Number(data.salaryMax) : null;
      if (min !== null && max !== null && !Number.isNaN(min) && !Number.isNaN(max)) {
        return min <= max;
      }
      return true;
    },
    { message: 'Minimum salary cannot exceed maximum salary.', path: ['salaryMax'] },
  )
  .refine(
    (data) =>
      data.companyId !== CUSTOM_COMPANY_OPTION ||
      Boolean(data.customCompanyName?.trim()),
    { message: 'Please enter a company name.', path: ['customCompanyName'] },
  );

type ApplicationFormValues = z.infer<typeof applicationFormSchema>;

interface ApplicationFormDialogProps {
  open: boolean;
  onClose: () => void;
  application?: Application | null;
}

export function ApplicationFormDialog({
  open,
  onClose,
  application,
}: ApplicationFormDialogProps) {
  const isEditing = Boolean(application);
  const { toast } = useToast();
  const { data: companiesData } = useCompanies({ limit: 100 });
  const createCompanyMutation = useCreateCompany();
  const createMutation = useCreateApplication();
  const updateMutation = useUpdateApplication();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    defaultValues: {
      roleTitle: '',
      companyId: '',
      customCompanyName: '',
      jobUrl: '',
      location: '',
      salaryMin: '',
      salaryMax: '',
      currency: 'USD',
      stage: 'SAVED',
      outcome: 'ACTIVE',
      appliedAt: '',
      description: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (application) {
      reset({
        roleTitle: application.roleTitle,
        companyId: application.companyId ?? '',
        customCompanyName: '',
        jobUrl: application.jobUrl ?? '',
        location: application.location ?? '',
        salaryMin: application.salaryMin !== null ? String(application.salaryMin) : '',
        salaryMax: application.salaryMax !== null ? String(application.salaryMax) : '',
        currency: application.currency ?? '',
        stage: application.stage,
        outcome: application.outcome,
        appliedAt: application.appliedAt ? application.appliedAt.slice(0, 10) : '',
        description: application.description ?? '',
      });
    } else {
      reset({
        roleTitle: '',
        companyId: '',
        customCompanyName: '',
        jobUrl: '',
        location: '',
        salaryMin: '',
        salaryMax: '',
        currency: 'USD',
        stage: 'SAVED',
        outcome: 'ACTIVE',
        appliedAt: '',
        description: '',
      });
    }
  }, [open, application, reset]);

  const selectedCompanyId = watch('companyId');

  const onSubmit = async (values: ApplicationFormValues) => {
    try {
      const salaryMin = values.salaryMin ? Number(values.salaryMin) : undefined;
      const salaryMax = values.salaryMax ? Number(values.salaryMax) : undefined;
      const appliedAtIso = values.appliedAt
        ? new Date(`${values.appliedAt}T00:00:00.000Z`).toISOString()
        : undefined;
      const resolvedCompanyId = await resolveSelectedCompanyId({
        selection: values.companyId,
        customName: values.customCompanyName,
        savedCompanies: companiesData?.items ?? [],
        createCompany: (payload) => createCompanyMutation.mutateAsync(payload),
      });

      if (application) {
        await updateMutation.mutateAsync({
          id: application.id,
          payload: {
            roleTitle: values.roleTitle,
            companyId: resolvedCompanyId ? resolvedCompanyId : null,
            jobUrl: values.jobUrl ? values.jobUrl : null,
            location: values.location ? values.location : null,
            salaryMin: salaryMin !== undefined ? salaryMin : null,
            salaryMax: salaryMax !== undefined ? salaryMax : null,
            currency: values.currency ? values.currency : null,
            description: values.description ? values.description : null,
            outcome: values.outcome as ApplicationOutcomeType,
            appliedAt: appliedAtIso ?? null,
          },
        });
        toast({ title: 'Application updated', variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          roleTitle: values.roleTitle,
          ...(resolvedCompanyId ? { companyId: resolvedCompanyId } : {}),
          ...(values.jobUrl ? { jobUrl: values.jobUrl } : {}),
          ...(values.location ? { location: values.location } : {}),
          ...(salaryMin !== undefined ? { salaryMin } : {}),
          ...(salaryMax !== undefined ? { salaryMax } : {}),
          ...(values.currency ? { currency: values.currency } : {}),
          ...(values.description ? { description: values.description } : {}),
          ...(values.stage ? { stage: values.stage as ApplicationStageType } : {}),
          ...(values.outcome ? { outcome: values.outcome as ApplicationOutcomeType } : {}),
          ...(appliedAtIso ? { appliedAt: appliedAtIso } : {}),
        });
        toast({ title: 'Application created', variant: 'success' });
      }
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Failed to save application.';
      toast({ title: 'Error', description: message, variant: 'error' });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Application' : 'New Application'}
      description={
        isEditing
          ? 'Update application details. Use the stage control or Kanban board to change pipeline stage.'
          : 'Add a job opportunity to your pipeline.'
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="app-roleTitle">Role Title *</Label>
          <Input id="app-roleTitle" placeholder="Senior Backend Engineer" {...register('roleTitle')} />
          {errors.roleTitle ? (
            <p className="text-xs text-rose-600">{errors.roleTitle.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <CompanySelectField
            selectId="app-companyId"
            customInputId="app-customCompanyName"
            savedCompanies={companiesData?.items ?? []}
            selectedValue={selectedCompanyId}
            selectProps={register('companyId')}
            customInputProps={register('customCompanyName')}
            customError={errors.customCompanyName?.message}
          />
          <div className="space-y-1.5">
            <Label htmlFor="app-location">Location</Label>
            <Input id="app-location" placeholder="Remote / New York, NY" {...register('location')} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {!isEditing ? (
            <div className="space-y-1.5">
              <Label htmlFor="app-stage">Initial Stage</Label>
              <Select id="app-stage" {...register('stage')}>
                {APPLICATION_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {STAGE_LABELS[st]}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="app-outcome">Outcome</Label>
            <Select id="app-outcome" {...register('outcome')}>
              {APPLICATION_OUTCOMES.map((out) => (
                <option key={out} value={out}>
                  {out.replace('_', ' ')}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-appliedAt">Applied Date</Label>
            <Input id="app-appliedAt" type="date" {...register('appliedAt')} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="app-jobUrl">Job Posting URL</Label>
          <Input
            id="app-jobUrl"
            type="url"
            placeholder="https://jobs.example.com/role/123"
            {...register('jobUrl')}
          />
          {errors.jobUrl ? (
            <p className="text-xs text-rose-600">{errors.jobUrl.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="app-salaryMin">Salary Min</Label>
            <Input id="app-salaryMin" type="number" min={0} placeholder="120000" {...register('salaryMin')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-salaryMax">Salary Max</Label>
            <Input id="app-salaryMax" type="number" min={0} placeholder="160000" {...register('salaryMax')} />
            {errors.salaryMax ? (
              <p className="text-xs text-rose-600">{errors.salaryMax.message}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-currency">Currency</Label>
            <Input id="app-currency" maxLength={10} placeholder="USD" {...register('currency')} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="app-description">Description</Label>
          <Textarea
            id="app-description"
            placeholder="Key requirements, team info, compensation notes..."
            {...register('description')}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Application'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
