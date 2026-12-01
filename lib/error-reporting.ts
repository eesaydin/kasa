import { collection, addDoc, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase/config";

export interface ErrorReport {
    userId: string;
    url: string;
    description: string;
    userAgent: string;
    timestamp: Timestamp | Date;
    status: "open" | "investigating" | "resolved";
    errorCode: string;
}

export async function submitErrorReport(
    description: string,
    userId: string
): Promise<string> {
    try {
        // Generate a short error code (e.g., ERR-X7Z-92A)
        const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
        const errorCode = `ERR-${randomPart.slice(0, 3)}-${randomPart.slice(3)}`;

        const report: ErrorReport = {
            userId,
            url: window.location.href,
            description,
            userAgent: navigator.userAgent,
            timestamp: Timestamp.now(),
            status: "open",
            errorCode,
        };

        await addDoc(collection(db, "bug_reports"), report);
        return errorCode;
    } catch (error) {
        console.error("Failed to submit error report:", error);
        throw new Error("Rapor gönderilemedi.");
    }
}
