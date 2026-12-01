'use client';

import { useState, useEffect } from 'react';
import { SupplierPayment, ManualDebtEntry, ManualDebtType, SupplierPaymentMethod } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Wallet, TrendingUp, TrendingDown, Pencil, Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPaymentMethod } from '@/lib/utils/supplier-export';
import { getManualDebtEntries } from '@/lib/firebase/suppliers';
import { formatCurrency } from '@/lib/utils/number-format';
import { useSupplierActions } from '@/hooks/use-suppliers';
import { toast } from 'sonner';

interface PaymentsTabProps {
  payments: SupplierPayment[];
  supplierId: string;
  loading: boolean;
  onPaymentUpdated?: () => void;
}

interface CombinedEntry {
  id: string;
  type: 'payment' | 'debt-increase' | 'debt-decrease';
  amount: number;
  timestamp: Date;
  paymentMethod?: 'cash' | 'eft' | 'check';
  description?: string;
  reason?: string;
}

interface EditModalState {
  open: boolean;
  entry: CombinedEntry | null;
  originalAmount: number;
  originalType?: ManualDebtType;
}

export default function PaymentsTab({ payments, supplierId, loading, onPaymentUpdated }: PaymentsTabProps) {
  const [manualEntries, setManualEntries] = useState<ManualDebtEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(true);
  const [editModal, setEditModal] = useState<EditModalState>({
    open: false,
    entry: null,
    originalAmount: 0,
  });
  const [editAmount, setEditAmount] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState<SupplierPaymentMethod>('cash');
  const [editType, setEditType] = useState<ManualDebtType>('increase');

  const { updatePayment, updateManualEntry, isProcessing } = useSupplierActions();

  // Fetch manual debt entries
  const fetchManualEntries = async () => {
    try {
      const entries = await getManualDebtEntries(supplierId);
      setManualEntries(entries);
    } catch (error) {
      console.error('Error fetching manual entries:', error);
    } finally {
      setEntriesLoading(false);
    }
  };

  useEffect(() => {
    fetchManualEntries();
  }, [supplierId]);

  const openEditModal = (entry: CombinedEntry) => {
    const originalType = entry.type === 'debt-increase' ? 'increase' : 'decrease';
    setEditModal({
      open: true,
      entry,
      originalAmount: entry.amount,
      originalType: entry.type !== 'payment' ? originalType : undefined,
    });
    setEditAmount(entry.amount.toString());
    setEditDescription(entry.description || entry.reason || '');
    setEditPaymentMethod(entry.paymentMethod || 'cash');
    setEditType(originalType);
  };

  const closeEditModal = () => {
    setEditModal({ open: false, entry: null, originalAmount: 0 });
    setEditAmount('');
    setEditDescription('');
    setEditPaymentMethod('cash');
    setEditType('increase');
  };

  const handleSaveEdit = async () => {
    if (!editModal.entry) return;

    const newAmount = parseFloat(editAmount);
    if (isNaN(newAmount) || newAmount <= 0) {
      toast.error('Geçerli bir tutar giriniz');
      return;
    }

    try {
      if (editModal.entry.type === 'payment') {
        // Normal ödeme güncelleme
        await updatePayment(
          editModal.entry.id,
          supplierId,
          editModal.originalAmount,
          newAmount,
          editPaymentMethod,
          editDescription
        );
        toast.success('Ödeme başarıyla güncellendi');
      } else {
        // Manuel borç girişi güncelleme
        await updateManualEntry(
          editModal.entry.id,
          supplierId,
          editModal.originalAmount,
          editModal.originalType!,
          newAmount,
          editType,
          editDescription
        );
        toast.success('Borç girişi başarıyla güncellendi');
      }

      closeEditModal();
      // Verileri yenile
      await fetchManualEntries();
      onPaymentUpdated?.();
    } catch (error: any) {
      toast.error(error.message || 'Güncelleme sırasında hata oluştu');
    }
  };

  if (loading || entriesLoading) {
    return (
      <Card className="py-4">
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  // Combine payments and manual entries, sort by date
  const combinedEntries: CombinedEntry[] = [
    ...payments.map((p) => ({
      id: p.id,
      type: 'payment' as const,
      amount: p.amount,
      timestamp: p.timestamp instanceof Date ? p.timestamp : (p.timestamp as any).toDate(),
      paymentMethod: p.paymentMethod,
      description: p.description,
    })),
    ...manualEntries.map((e) => {
      const entryType = e.type === 'increase' ? 'debt-increase' : 'debt-decrease';
      return {
        id: e.id,
        type: entryType as 'debt-increase' | 'debt-decrease',
        amount: e.amount,
        timestamp: e.timestamp instanceof Date ? e.timestamp : (e.timestamp as any).toDate(),
        reason: e.reason,
      };
    }),
  ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

  if (combinedEntries.length === 0) {
    return (
      <Card className="py-4">
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 sm:py-12 text-center">
            <Wallet className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
            <h3 className="text-base sm:text-lg font-semibold mb-2">Ödeme Bulunamadı</h3>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Bu tedarikçiye henüz ödeme yapılmamıştır.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const totalPayments = payments.reduce((sum, p) => sum + p.amount, 0);
  const totalIncreases = manualEntries
    .filter((e) => e.type === 'increase')
    .reduce((sum, e) => sum + e.amount, 0);
  const totalDecreases = manualEntries
    .filter((e) => e.type === 'decrease')
    .reduce((sum, e) => sum + e.amount, 0);

  return (
    <>
      <Card className="py-4">
        <CardHeader className="py-2 sm:py-4">
          <CardTitle className="text-base sm:text-lg">Ödeme Geçmişi</CardTitle>
        </CardHeader>

        <CardContent className="px-3 sm:px-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Tarih</TableHead>
                <TableHead>Tür</TableHead>
                <TableHead>Açıklama</TableHead>
                <TableHead className="text-right">Tutar</TableHead>
                <TableHead className="w-[60px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {combinedEntries.map((entry) => {
                return (
                  <TableRow key={entry.id}>
                    <TableCell>
                      {entry.timestamp.toLocaleDateString('tr-TR', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </TableCell>
                    <TableCell>
                      {entry.type === 'payment' ? (
                        <Badge variant="secondary">
                          Ödeme
                        </Badge>
                      ) : entry.type === 'debt-increase' ? (
                        <Badge variant="outline" className="border-orange-600 text-orange-600">
                          <TrendingUp className="h-3 w-3 mr-1" />
                          Borç Artışı
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          <TrendingDown className="h-3 w-3 mr-1" />
                          Borç Azalışı
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {entry.type === 'payment' && entry.paymentMethod ? (
                        <div className="space-y-1">
                          <span className="text-sm">
                            {formatPaymentMethod(entry.paymentMethod)}
                          </span>
                          {entry.description && (
                            <p className="text-xs text-muted-foreground">
                              {entry.description}
                            </p>
                          )}
                        </div>
                      ) : entry.reason ? (
                        <span className="text-sm text-muted-foreground">
                          {entry.reason}
                        </span>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <span
                        className={
                          entry.type === 'debt-increase'
                            ? 'text-orange-600 font-medium'
                            : 'font-medium'
                        }
                      >
                        {entry.type === 'payment' || entry.type === 'debt-decrease'
                          ? '-'
                          : '+'}
                        {formatCurrency(entry.amount)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => openEditModal(entry)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          {/* Summary */}
          <div className="mt-6 pt-4 border-t">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Toplam Ödeme</p>
                <p className="text-xl font-bold">
                  {formatCurrency(totalPayments)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {payments.length} işlem
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Manuel Artış</p>
                <p className="text-xl font-bold text-orange-600">
                  {formatCurrency(totalIncreases)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {manualEntries.filter((e) => e.type === 'increase').length} işlem
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Manuel Azalış</p>
                <p className="text-xl font-bold">
                  {formatCurrency(totalDecreases)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {manualEntries.filter((e) => e.type === 'decrease').length} işlem
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Net Ödenen</p>
                <p className="text-xl font-bold">
                  {formatCurrency(totalPayments + totalDecreases)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Ödemeler + manuel azalışlar
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Edit Modal */}
      <Dialog open={editModal.open} onOpenChange={(open) => !open && closeEditModal()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editModal.entry?.type === 'payment' ? 'Ödeme Düzenle' : 'Borç Girişi Düzenle'}
            </DialogTitle>
            <DialogDescription>
              Girişi güncelleyin. Tutar değişikliği tedarikçi bakiyesine otomatik yansıyacaktır.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {/* Amount */}
            <div className="space-y-2">
              <Label htmlFor="edit-amount">Tutar (₺)</Label>
              <Input
                id="edit-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={editAmount}
                onChange={(e) => setEditAmount(e.target.value)}
                placeholder="0.00"
              />
              {editModal.entry && editModal.originalAmount !== parseFloat(editAmount || '0') && (
                <p className="text-xs text-muted-foreground">
                  Orijinal tutar: {formatCurrency(editModal.originalAmount)}
                  {!isNaN(parseFloat(editAmount)) && (
                    <span className={parseFloat(editAmount) > editModal.originalAmount ? ' text-red-500' : ' text-green-500'}>
                      {' → '}Fark: {parseFloat(editAmount) > editModal.originalAmount ? '+' : ''}
                      {formatCurrency(parseFloat(editAmount) - editModal.originalAmount)}
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* Payment Method (only for payments) */}
            {editModal.entry?.type === 'payment' && (
              <div className="space-y-2">
                <Label>Ödeme Yöntemi</Label>
                <Select
                  value={editPaymentMethod}
                  onValueChange={(value) => setEditPaymentMethod(value as SupplierPaymentMethod)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Nakit</SelectItem>
                    <SelectItem value="eft">EFT/Havale</SelectItem>
                    <SelectItem value="check">Çek</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Type (only for manual entries) */}
            {editModal.entry?.type !== 'payment' && (
              <div className="space-y-2">
                <Label>Tür</Label>
                <Select
                  value={editType}
                  onValueChange={(value) => setEditType(value as ManualDebtType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="increase">Borç Artışı</SelectItem>
                    <SelectItem value="decrease">Borç Azalışı</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="edit-description">
                {editModal.entry?.type === 'payment' ? 'Açıklama' : 'Sebep'}
              </Label>
              <Textarea
                id="edit-description"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder={editModal.entry?.type === 'payment' ? 'Ödeme açıklaması' : 'Borç girişi sebebi'}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeEditModal} disabled={isProcessing}>
              İptal
            </Button>
            <Button onClick={handleSaveEdit} disabled={isProcessing}>
              {isProcessing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
