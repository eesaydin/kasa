"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/auth-context";
import { AlertTestCard } from "@/components/online-orders/alert-test-card";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Lock, Shield, AlertCircle, CheckCircle2, Star, ChevronUp, ChevronDown, RotateCcw, X, Plus, Clock, Store, ChevronRight } from "lucide-react";
import { checkPinStrength } from "@/lib/pin-utils";
import { DEFAULT_QUICK_ACCESS_ORDER } from "@/components/app-sidebar";

const PIN_TIMEOUT_OPTIONS = [
  { value: 1, label: "1 dk", tag: "Hızlı" },
  { value: 3, label: "3 dk", tag: "Standart" },
  { value: 5, label: "5 dk", tag: "Önerilen" },
  { value: 10, label: "10 dk", tag: "" },
  { value: 15, label: "15 dk", tag: "" },
  { value: 30, label: "30 dk", tag: "Uzun" },
];

export default function SettingsPage() {
  const { userProfile, updatePin, togglePinEnabled, updatePinTimeout, updateQuickAccessOrder, loading } = useAuth();
  const { toast } = useToast();

  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUpdatingTimeout, setIsUpdatingTimeout] = useState(false);
  const [pinStrength, setPinStrength] = useState<string | null>(null);
  const [showPinForm, setShowPinForm] = useState(false);

  const isPinSet = userProfile?.pin !== undefined && userProfile?.pin !== null;
  const isPinEnabled = userProfile?.pinEnabled === true;
  const currentTimeout = userProfile?.pinTimeout ?? 3;

  // PIN strength check on input
  const handlePinChange = (value: string) => {
    setNewPin(value);

    // Only check strength if we have 4 digits
    if (value.length === 4) {
      const strengthError = checkPinStrength(value);
      setPinStrength(strengthError);
    } else {
      setPinStrength(null);
    }
  };

  // Handle PIN setup/change
  const handleSetPin = async () => {
    // Validation
    if (newPin.length !== 4 || confirmPin.length !== 4) {
      toast({
        title: "Geçersiz PIN",
        description: "PIN 4 haneli olmalıdır",
        variant: "destructive",
      });
      return;
    }

    if (newPin !== confirmPin) {
      toast({
        title: "PIN Eşleşmiyor",
        description: "Girdiğiniz PIN'ler aynı olmalıdır",
        variant: "destructive",
      });
      return;
    }

    // Check strength
    const strengthError = checkPinStrength(newPin);
    if (strengthError) {
      toast({
        title: "Güvensiz PIN",
        description: strengthError,
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      await updatePin(newPin, true); // Set PIN and enable it
      toast({
        title: "Başarılı",
        description: isPinSet ? "PIN değiştirildi" : "PIN ayarlandı ve aktif edildi",
      });
      setNewPin("");
      setConfirmPin("");
      setShowPinForm(false);
      setPinStrength(null);
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "PIN ayarlanırken bir hata oluştu",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle PIN toggle
  const handleTogglePinEnabled = async (enabled: boolean) => {
    if (!isPinSet) {
      toast({
        title: "PIN Ayarlanmamış",
        description: "Önce bir PIN oluşturmalısınız",
        variant: "destructive",
      });
      return;
    }

    try {
      await togglePinEnabled(enabled);
      toast({
        title: "Başarılı",
        description: enabled ? "PIN kilidi aktif edildi" : "PIN kilidi devre dışı bırakıldı",
      });
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "PIN durumu değiştirilirken bir hata oluştu",
        variant: "destructive",
      });
    }
  };

  // Handle Timeout change
  const handleTimeoutChange = async (minutes: number) => {
    if (minutes === currentTimeout || isUpdatingTimeout) return;

    setIsUpdatingTimeout(true);
    try {
      await updatePinTimeout(minutes);
      toast({
        title: "Başarılı",
        description: `Otomatik kilit süresi ${minutes} dakika olarak güncellendi`,
      });
    } catch (error: any) {
      toast({
        title: "Hata",
        description: error.message || "Kilit süresi güncellenirken bir hata oluştu",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingTimeout(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}

        {/* User Info */}
        <Card className="p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-full bg-primary/10">
              <Shield className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">{userProfile?.name}</h2>
              <p className="text-sm text-muted-foreground">{userProfile?.email}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Rol: <span className="font-medium">{userProfile?.role === "admin" ? "Yönetici" : "Kasiyer"}</span>
              </p>
            </div>
          </div>
        </Card>

        {userProfile?.role === "admin" && (
          <Link href="/settings/online-listings" className="block">
            <Card className="p-6 transition-colors hover:bg-muted/40">
              <div className="flex items-center gap-3">
                <Store className="w-6 h-6 flex-shrink-0 text-primary" />
                <div className="flex-1">
                  <h3 className="text-xl font-semibold mb-1">Online Satış Kontrolü</h3>
                  <p className="text-sm text-muted-foreground">
                    Stoğu ile online satışı uyuşmayan ürünleri görün, eşleşmeyenleri eşleştirin.
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 flex-shrink-0 text-muted-foreground" />
              </div>
            </Card>
          </Link>
        )}

        {/* Quick Access Order Settings */}
        <QuickAccessOrderCard
          currentOrder={userProfile?.quickAccessOrder || DEFAULT_QUICK_ACCESS_ORDER}
          onSave={updateQuickAccessOrder}
        />

        <AlertTestCard />

        {/* PIN Lock Settings */}
        <Card className="p-6 space-y-6">
          <div className="flex items-start gap-3">
            <Lock className="w-6 h-6 text-primary mt-1" />
            <div className="flex-1">
              <h3 className="text-xl font-semibold mb-2">PIN Kilidi</h3>
              <p className="text-sm text-muted-foreground">
                Ekranda {currentTimeout} dakika hareketsizlik sonrasında veya sayfayı yeniden açtığınızda
                4 haneli PIN ile oturum kilidini aktif edebilirsiniz.
              </p>
            </div>
          </div>

          {/* PIN Status */}
          <div className="bg-muted/50 rounded-lg p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isPinSet ? 'bg-green-500' : 'bg-gray-400'}`} />
                <span className="text-sm font-medium">
                  PIN Durumu: {isPinSet ? "Ayarlanmış" : "Ayarlanmamış"}
                </span>
              </div>
              {isPinSet && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPinForm(!showPinForm)}
                >
                  {showPinForm ? "İptal" : "PIN'i Değiştir"}
                </Button>
              )}
            </div>

            {isPinSet && (
              <>
                <div className="flex items-center justify-between pt-3 border-t">
                  <Label htmlFor="pin-toggle" className="text-sm cursor-pointer">
                    PIN Kilidini Aktif Et
                  </Label>
                  <Switch
                    id="pin-toggle"
                    checked={isPinEnabled}
                    onCheckedChange={handleTogglePinEnabled}
                  />
                </div>

                {/* Auto-lock Timeout Selector */}
                <div className="pt-3 border-t space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="text-sm font-medium flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-primary" />
                        Otomatik Kilit Süresi
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Hareketsiz kalındığında PIN ekran koruyucunun devreye gireceği bekleme süresi
                      </p>
                    </div>
                    {isUpdatingTimeout && (
                      <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    )}
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                    {PIN_TIMEOUT_OPTIONS.map((option) => {
                      const isSelected = currentTimeout === option.value;
                      return (
                        <Button
                          key={option.value}
                          type="button"
                          variant={isSelected ? "default" : "outline"}
                          size="sm"
                          disabled={isUpdatingTimeout}
                          onClick={() => handleTimeoutChange(option.value)}
                          className={`h-11 flex flex-col justify-center items-center py-1 transition-all ${
                            isSelected
                              ? "font-semibold shadow-xs ring-2 ring-primary/30"
                              : "hover:bg-muted"
                          }`}
                        >
                          <span className="text-sm">{option.label}</span>
                          {option.tag && (
                            <span
                              className={`text-[10px] leading-tight opacity-80 ${
                                isSelected ? "text-primary-foreground" : "text-muted-foreground"
                              }`}
                            >
                              {option.tag}
                            </span>
                          )}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* PIN Setup Form */}
          {(!isPinSet || showPinForm) && (
            <div className="space-y-4 pt-4 border-t">
              <div className="space-y-2">
                <Label htmlFor="new-pin">Yeni PIN (4 Haneli)</Label>
                <Input
                  id="new-pin"
                  type="password"
                  maxLength={4}
                  placeholder="••••"
                  value={newPin}
                  onChange={(e) => handlePinChange(e.target.value.replace(/\D/g, ""))}
                  disabled={isSubmitting}
                  className="text-center text-2xl tracking-widest"
                />

                {/* PIN Strength Indicator */}
                {newPin.length === 4 && (
                  <div className="flex items-start gap-2 mt-2">
                    {pinStrength ? (
                      <>
                        <AlertCircle className="w-4 h-4 text-destructive mt-0.5" />
                        <p className="text-sm text-destructive">{pinStrength}</p>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5" />
                        <p className="text-sm text-green-600">PIN güvenli görünüyor</p>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm-pin">PIN'i Onayla</Label>
                <Input
                  id="confirm-pin"
                  type="password"
                  maxLength={4}
                  placeholder="••••"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                  disabled={isSubmitting}
                  className="text-center text-2xl tracking-widest"
                />

                {/* Match Indicator */}
                {confirmPin.length === 4 && newPin.length === 4 && (
                  <div className="flex items-start gap-2 mt-2">
                    {newPin === confirmPin ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5" />
                        <p className="text-sm text-green-600">PIN'ler eşleşiyor</p>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4 text-destructive mt-0.5" />
                        <p className="text-sm text-destructive">PIN'ler eşleşmiyor</p>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Security Tips */}
              <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-lg p-4">
                <h4 className="text-sm font-semibold text-blue-900 dark:text-blue-100 mb-2">
                  Güvenlik İpuçları:
                </h4>
                <ul className="text-xs text-blue-800 dark:text-blue-200 space-y-1">
                  <li>• Ardışık rakamlar kullanmayın (örn: 1234, 4321)</li>
                  <li>• Aynı rakamları tekrarlamayın (örn: 1111, 2222)</li>
                  <li>• Yaygın PIN'lerden kaçının (örn: 0000, 1212)</li>
                  <li>• Doğum tarihiniz gibi kolay tahmin edilebilir bilgiler kullanmayın</li>
                </ul>
              </div>

              <Button
                onClick={handleSetPin}
                disabled={isSubmitting || newPin.length !== 4 || confirmPin.length !== 4}
                className="w-full"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Kaydediliyor...
                  </>
                ) : (
                  isPinSet ? "PIN'i Güncelle" : "PIN'i Ayarla ve Aktif Et"
                )}
              </Button>
            </div>
          )}

          {/* Info Box */}
          {isPinEnabled && (
            <div className="bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 mt-0.5" />
                <div className="text-sm text-green-800 dark:text-green-200">
                  <p className="font-medium mb-1">PIN kilidi aktif</p>
                  <p>
                    {currentTimeout} dakika hareketsizlik sonrasında veya sayfayı yeniden açtığınızda
                    PIN girmeniz istenecektir. Oturum açık kalacak, sadece ekran kilitlenecektir.
                  </p>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}


interface QuickAccessOrderCardProps {
  currentOrder: string[];
  onSave: (order: string[]) => Promise<void>;
}

function QuickAccessOrderCard({ currentOrder, onSave }: QuickAccessOrderCardProps) {
  const [order, setOrder] = useState<string[]>(currentOrder);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();
  const { userProfile } = useAuth();

  const isAdmin = userProfile?.role === "admin";

  // Tüm sayfa etiketleri
  const allPageLabels: Record<string, string> = {
    "/": "Gösterge Paneli",
    "/pos": "Yeni Satış",
    "/refund": "Satışlar",
    "/customers": "Müşteriler",
    "/products": "Ürünler",
    "/suppliers": "Tedarikçiler",
    "/reports": "Raporlar",
    "/expenses": "Gelir Gider",
  };

  // Admin only sayfalar
  const adminOnlyPages = ["/products", "/suppliers", "/reports", "/expenses"];

  // Kullanıcının görebileceği tüm sayfalar
  const availablePages = Object.keys(allPageLabels).filter(
    (url) => !adminOnlyPages.includes(url) || isAdmin
  );

  const hasChanges = JSON.stringify(order) !== JSON.stringify(currentOrder);
  const isDefault = JSON.stringify(order) === JSON.stringify(DEFAULT_QUICK_ACCESS_ORDER);

  const moveUp = (index: number) => {
    if (index === 0) return;
    const newOrder = [...order];
    [newOrder[index - 1], newOrder[index]] = [newOrder[index], newOrder[index - 1]];
    setOrder(newOrder);
  };

  const moveDown = (index: number) => {
    if (index === order.length - 1) return;
    const newOrder = [...order];
    [newOrder[index], newOrder[index + 1]] = [newOrder[index + 1], newOrder[index]];
    setOrder(newOrder);
  };

  const removeFromQuickAccess = (url: string) => {
    setOrder(order.filter((u) => u !== url));
  };

  const addToQuickAccess = (url: string) => {
    setOrder([...order, url]);
  };

  const resetToDefault = () => {
    setOrder(DEFAULT_QUICK_ACCESS_ORDER.filter(
      (url) => !adminOnlyPages.includes(url) || isAdmin
    ));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(order);
      toast({
        title: "Başarılı",
        description: "Hızlı erişim ayarları kaydedildi",
      });
    } catch (error) {
      toast({
        title: "Hata",
        description: "Ayarlar kaydedilemedi",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Hızlı erişimde olmayan sayfalar
  const notInQuickAccess = availablePages.filter((url) => !order.includes(url));

  return (
    <Card className="p-6 space-y-6">
      <div className="flex items-start gap-3">
        <Star className="w-6 h-6 text-primary mt-1" />
        <div className="flex-1">
          <h3 className="text-xl font-semibold mb-2">Hızlı Erişim</h3>
          <p className="text-sm text-muted-foreground">
            Sidebar&apos;daki hızlı erişim menüsünü özelleştirin. Sayfaları ekleyip çıkarabilir ve sıralayabilirsiniz.
          </p>
        </div>
      </div>

      {/* Mevcut Hızlı Erişim Öğeleri */}
      <div className="space-y-2">
        <Label className="text-sm font-medium">Hızlı Erişim Menüsü</Label>
        {order.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            Henüz hızlı erişime sayfa eklenmemiş
          </p>
        ) : (
          order.map((url, index) => (
            <div
              key={url}
              className="flex items-center justify-between bg-muted/50 rounded-lg p-3"
            >
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-muted-foreground w-5">
                  {index + 1}.
                </span>
                <span className="font-medium">{allPageLabels[url] || url}</span>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => moveUp(index)}
                  disabled={index === 0}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => moveDown(index)}
                  disabled={index === order.length - 1}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive hover:text-destructive"
                  onClick={() => removeFromQuickAccess(url)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Eklenebilecek Sayfalar */}
      {notInQuickAccess.length > 0 && (
        <div className="space-y-2">
          <Label className="text-sm font-medium">Eklenebilecek Sayfalar</Label>
          <div className="flex flex-wrap gap-2">
            {notInQuickAccess.map((url) => (
              <Button
                key={url}
                variant="outline"
                size="sm"
                onClick={() => addToQuickAccess(url)}
                className="gap-1"
              >
                <Plus className="h-3 w-3" />
                {allPageLabels[url]}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-2 border-t">
        <Button
          variant="outline"
          size="sm"
          onClick={resetToDefault}
          disabled={isDefault || isSaving}
        >
          <RotateCcw className="h-4 w-4 mr-2" />
          Varsayılana Sıfırla
        </Button>
        <Button
          onClick={handleSave}
          disabled={!hasChanges || isSaving}
          size="sm"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Kaydediliyor...
            </>
          ) : (
            "Kaydet"
          )}
        </Button>
      </div>
    </Card>
  );
}

