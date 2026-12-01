"use client";

import { useState } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/auth-context";
import { submitErrorReport } from "@/lib/error-reporting";
import { Loader2, CheckCircle, AlertCircle } from "lucide-react";

interface ErrorReporterModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

export function ErrorReporterModal({ open, onOpenChange }: ErrorReporterModalProps) {
    const { userProfile } = useAuth();
    const [description, setDescription] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [result, setResult] = useState<{ success: boolean; code?: string; error?: string } | null>(null);

    const handleSubmit = async () => {
        if (!description.trim() || !userProfile) return;

        setIsSubmitting(true);
        try {
            const code = await submitErrorReport(description, userProfile.id);
            setResult({ success: true, code });
            setDescription("");
        } catch (error) {
            setResult({ success: false, error: "Rapor gönderilemedi. Lütfen tekrar deneyin." });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleClose = () => {
        onOpenChange(false);
        // Reset state after a short delay so the user doesn't see the flicker
        setTimeout(() => {
            setResult(null);
            setDescription("");
        }, 300);
    };

    return (
        <Dialog open={open} onOpenChange={handleClose}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Hata Bildir</DialogTitle>
                    <DialogDescription>
                        Karşılaştığınız sorunu kısaca açıklayın. Sistem otomatik olarak teknik detayları ekleyecektir.
                    </DialogDescription>
                </DialogHeader>

                {result?.success ? (
                    <div className="flex flex-col items-center justify-center py-6 space-y-4 text-center">
                        <CheckCircle className="w-12 h-12 text-green-500" />
                        <div className="space-y-2">
                            <h3 className="font-medium">Rapor Gönderildi</h3>
                            <p className="text-sm text-muted-foreground">
                                Takip Kodunuz: <span className="font-mono font-bold text-foreground">{result.code}</span>
                            </p>
                        </div>
                        <Button onClick={handleClose} className="w-full">Tamam</Button>
                    </div>
                ) : (
                    <div className="grid gap-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="description">Sorun Açıklaması</Label>
                            <Textarea
                                id="description"
                                placeholder="Örn: Ürün eklerken sayfa dondu..."
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="min-h-[100px]"
                            />
                        </div>
                        {result?.error && (
                            <div className="flex items-center gap-2 text-sm text-red-500">
                                <AlertCircle className="w-4 h-4" />
                                {result.error}
                            </div>
                        )}
                        <DialogFooter>
                            <Button variant="outline" onClick={handleClose} disabled={isSubmitting}>
                                İptal
                            </Button>
                            <Button onClick={handleSubmit} disabled={!description.trim() || isSubmitting}>
                                {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                Gönder
                            </Button>
                        </DialogFooter>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
