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
import { useCreateNote, useUpdateNote } from '@/lib/hooks/use-notes';
import { NoteItem } from '@/lib/types';

const noteSchema = z.object({
  title: z.string().trim().max(200).optional(),
  content: z.string().trim().min(1, 'Note content is required.').max(10000),
});

type NoteFormValues = z.infer<typeof noteSchema>;

interface NoteFormDialogProps {
  open: boolean;
  onClose: () => void;
  note?: NoteItem | null;
  applicationId?: string;
  companyId?: string | null;
}

export function NoteFormDialog({
  open,
  onClose,
  note,
  applicationId,
  companyId,
}: NoteFormDialogProps) {
  const isEditing = Boolean(note);
  const { toast } = useToast();
  const createMutation = useCreateNote();
  const updateMutation = useUpdateNote();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NoteFormValues>({
    resolver: zodResolver(noteSchema),
    defaultValues: { title: '', content: '' },
  });

  useEffect(() => {
    if (!open) return;
    if (note) {
      reset({
        title: note.title ?? '',
        content: note.content,
      });
    } else {
      reset({ title: '', content: '' });
    }
  }, [open, note, reset]);

  const onSubmit = async (values: NoteFormValues) => {
    try {
      if (note) {
        await updateMutation.mutateAsync({
          id: note.id,
          payload: {
            title: values.title ? values.title : null,
            content: values.content,
          },
        });
        toast({ title: 'Note updated', variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          ...(values.title ? { title: values.title } : {}),
          content: values.content,
          ...(applicationId ? { applicationId } : {}),
          ...(companyId ? { companyId } : {}),
        });
        toast({ title: 'Note added', variant: 'success' });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to save note.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Note' : 'Add Note'}
      description="Capture interview prep, recruiter feedback, or role details."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="note-title">Title (optional)</Label>
          <Input id="note-title" placeholder="Technical screen debrief" {...register('title')} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="note-content">Content *</Label>
          <Textarea
            id="note-content"
            rows={5}
            placeholder="Write your note..."
            {...register('content')}
          />
          {errors.content ? (
            <p className="text-xs text-rose-600">{errors.content.message}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Note' : 'Create Note'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
