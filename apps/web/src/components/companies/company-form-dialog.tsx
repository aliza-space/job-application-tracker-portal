'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useCreateCompany, useUpdateCompany } from '@/lib/hooks/use-companies';
import { Company } from '@/lib/types';

const companySchema = z.object({
  name: z.string().trim().min(1, 'Company name is required.').max(160),
  website: z
    .string()
    .trim()
    .refine(
      (val) => !val || /^https?:\/\/.+/.test(val),
      'Website must start with http:// or https://',
    )
    .optional(),
  industry: z.string().trim().max(120).optional(),
  location: z.string().trim().max(160).optional(),
  notes: z.string().max(2000).optional(),
});

type CompanyFormValues = z.infer<typeof companySchema>;

interface CompanyFormDialogProps {
  open: boolean;
  onClose: () => void;
  company?: Company | null;
}

export function CompanyFormDialog({ open, onClose, company }: CompanyFormDialogProps) {
  const isEditing = Boolean(company);
  const { toast } = useToast();
  const createMutation = useCreateCompany();
  const updateMutation = useUpdateCompany();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(companySchema),
    defaultValues: { name: '', website: '', industry: '', location: '', notes: '' },
  });

  useEffect(() => {
    if (!open) return;
    if (company) {
      reset({
        name: company.name,
        website: company.website ?? '',
        industry: company.industry ?? '',
        location: company.location ?? '',
        notes: company.notes ?? '',
      });
    } else {
      reset({ name: '', website: '', industry: '', location: '', notes: '' });
    }
  }, [open, company, reset]);

  const onSubmit = async (values: CompanyFormValues) => {
    try {
      if (company) {
        await updateMutation.mutateAsync({
          id: company.id,
          payload: {
            name: values.name,
            website: values.website ? values.website : null,
            industry: values.industry ? values.industry : null,
            location: values.location ? values.location : null,
            notes: values.notes ? values.notes : null,
          },
        });
        toast({ title: 'Company updated', variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          name: values.name,
          ...(values.website ? { website: values.website } : {}),
          ...(values.industry ? { industry: values.industry } : {}),
          ...(values.location ? { location: values.location } : {}),
          ...(values.notes ? { notes: values.notes } : {}),
        });
        toast({ title: 'Company created', variant: 'success' });
      }
      onClose();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Failed to save company.';
      toast({ title: 'Error', description: message, variant: 'error' });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Company' : 'Add Company'}
      description="Maintain target company profiles linked to your applications."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="company-name">Company Name *</Label>
          <Input id="company-name" placeholder="Acme Corp" {...register('name')} />
          {errors.name ? (
            <p className="text-xs text-rose-600">{errors.name.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="company-industry">Industry</Label>
            <Input id="company-industry" placeholder="Cloud Infrastructure" {...register('industry')} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="company-location">Location</Label>
            <Input id="company-location" placeholder="San Francisco, CA" {...register('location')} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="company-website">Website</Label>
          <Input id="company-website" type="url" placeholder="https://acme.example.com" {...register('website')} />
          {errors.website ? (
            <p className="text-xs text-rose-600">{errors.website.message}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="company-notes">Notes</Label>
          <Textarea id="company-notes" placeholder="Engineering culture, tech stack..." {...register('notes')} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Company'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
