'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { CompanySelectField } from '@/components/companies/company-select-field';
import { ApiClientError } from '@/lib/api-client';
import {
  CUSTOM_COMPANY_OPTION,
  resolveSelectedCompanyId,
} from '@/lib/company-presets';
import { useCompanies, useCreateCompany } from '@/lib/hooks/use-companies';
import { useCreateContact, useUpdateContact } from '@/lib/hooks/use-contacts';
import { Contact } from '@/lib/types';

const contactSchema = z
  .object({
    name: z.string().trim().min(1, 'Contact name is required.').max(160),
    companyId: z.string().optional(),
    customCompanyName: z.string().trim().max(160).optional(),
  email: z
    .string()
    .trim()
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Enter a valid email address.')
    .optional(),
  phone: z.string().trim().max(50).optional(),
  roleTitle: z.string().trim().max(160).optional(),
  linkedinUrl: z
    .string()
    .trim()
    .refine(
      (v) => !v || /^https?:\/\/.+/.test(v),
      'LinkedIn URL must start with http:// or https://',
    )
    .optional(),
  })
  .refine(
    (data) =>
      data.companyId !== CUSTOM_COMPANY_OPTION ||
      Boolean(data.customCompanyName?.trim()),
    { message: 'Please enter a company name.', path: ['customCompanyName'] },
  );

type ContactFormValues = z.infer<typeof contactSchema>;

interface ContactFormDialogProps {
  open: boolean;
  onClose: () => void;
  contact?: Contact | null;
}

export function ContactFormDialog({ open, onClose, contact }: ContactFormDialogProps) {
  const isEditing = Boolean(contact);
  const { toast } = useToast();
  const companiesQuery = useCompanies({ limit: 100 });
  const createCompanyMutation = useCreateCompany();
  const createMutation = useCreateContact();
  const updateMutation = useUpdateContact();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: '',
      companyId: '',
      customCompanyName: '',
      email: '',
      phone: '',
      roleTitle: '',
      linkedinUrl: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (contact) {
      reset({
        name: contact.name,
        companyId: contact.companyId ?? '',
        customCompanyName: '',
        email: contact.email ?? '',
        phone: contact.phone ?? '',
        roleTitle: contact.roleTitle ?? '',
        linkedinUrl: contact.linkedinUrl ?? '',
      });
    } else {
      reset({
        name: '',
        companyId: '',
        customCompanyName: '',
        email: '',
        phone: '',
        roleTitle: '',
        linkedinUrl: '',
      });
    }
  }, [open, contact, reset]);

  const selectedCompanyId = watch('companyId');

  const onSubmit = async (values: ContactFormValues) => {
    try {
      const resolvedCompanyId = await resolveSelectedCompanyId({
        selection: values.companyId,
        customName: values.customCompanyName,
        savedCompanies: companiesQuery.data?.items ?? [],
        createCompany: (payload) => createCompanyMutation.mutateAsync(payload),
      });

      if (contact) {
        await updateMutation.mutateAsync({
          id: contact.id,
          payload: {
            name: values.name,
            companyId: resolvedCompanyId ? resolvedCompanyId : null,
            email: values.email ? values.email : null,
            phone: values.phone ? values.phone : null,
            roleTitle: values.roleTitle ? values.roleTitle : null,
            linkedinUrl: values.linkedinUrl ? values.linkedinUrl : null,
          },
        });
        toast({ title: 'Contact updated', variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          name: values.name,
          ...(resolvedCompanyId ? { companyId: resolvedCompanyId } : {}),
          ...(values.email ? { email: values.email } : {}),
          ...(values.phone ? { phone: values.phone } : {}),
          ...(values.roleTitle ? { roleTitle: values.roleTitle } : {}),
          ...(values.linkedinUrl ? { linkedinUrl: values.linkedinUrl } : {}),
        });
        toast({ title: 'Contact created', variant: 'success' });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to save contact.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Contact' : 'Add Contact'}
      description="Save recruiters, hiring managers, and referrals."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="contact-name">Name *</Label>
          <Input id="contact-name" placeholder="Taylor Recruiter" {...register('name')} />
          {errors.name ? (
            <p className="text-xs text-rose-600">{errors.name.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="contact-roleTitle">Job Title</Label>
            <Input
              id="contact-roleTitle"
              placeholder="Technical Recruiter"
              {...register('roleTitle')}
            />
          </div>
          <CompanySelectField
            selectId="contact-companyId"
            customInputId="contact-customCompanyName"
            savedCompanies={companiesQuery.data?.items ?? []}
            selectedValue={selectedCompanyId}
            selectProps={register('companyId')}
            customInputProps={register('customCompanyName')}
            customError={errors.customCompanyName?.message}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="contact-email">Email</Label>
            <Input
              id="contact-email"
              type="email"
              placeholder="taylor@company.com"
              {...register('email')}
            />
            {errors.email ? (
              <p className="text-xs text-rose-600">{errors.email.message}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-phone">Phone</Label>
            <Input id="contact-phone" placeholder="+1 555-0100" {...register('phone')} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="contact-linkedinUrl">LinkedIn / Profile URL</Label>
          <Input
            id="contact-linkedinUrl"
            type="url"
            placeholder="https://linkedin.com/in/taylor"
            {...register('linkedinUrl')}
          />
          {errors.linkedinUrl ? (
            <p className="text-xs text-rose-600">{errors.linkedinUrl.message}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Contact'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
