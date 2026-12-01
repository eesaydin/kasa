import { Supplier } from '@/types';
import { Card } from '@/components/ui/card';
import { Phone, Mail, MapPin } from 'lucide-react';

interface SupplierHeaderProps {
  supplier: Supplier;
}

export default function SupplierHeader({ supplier }: SupplierHeaderProps) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {/* Phone */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="bg-muted p-1.5 sm:p-2 rounded-lg">
            <Phone className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-sm text-muted-foreground">Telefon</p>
            <p className="font-medium text-xs sm:text-sm truncate">{supplier.phone || '-'}</p>
          </div>
        </div>

        {/* Email */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="bg-muted p-1.5 sm:p-2 rounded-lg">
            <Mail className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-sm text-muted-foreground">E-posta</p>
            <p className="font-medium text-xs sm:text-sm truncate">{supplier.email || '-'}</p>
          </div>
        </div>

        {/* Address */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="bg-muted p-1.5 sm:p-2 rounded-lg">
            <MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] sm:text-sm text-muted-foreground">Adres</p>
            <p className="font-medium text-xs sm:text-sm truncate">{supplier.address || '-'}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}
