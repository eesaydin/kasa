import { useState, useEffect } from "react";
import { collection, query, orderBy, getDocs, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/config";
import { ErrorReport } from "@/lib/error-reporting";

export interface ErrorReportWithId extends ErrorReport {
    id: string;
}

export function useBugReports() {
    const [reports, setReports] = useState<ErrorReportWithId[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const fetchReports = async () => {
        setIsLoading(true);
        try {
            const q = query(collection(db, "bug_reports"), orderBy("timestamp", "desc"));
            const snapshot = await getDocs(q);
            const data = snapshot.docs.map((doc) => ({
                id: doc.id,
                ...doc.data(),
            })) as ErrorReportWithId[];
            setReports(data);
        } catch (error) {
            console.error("Error fetching bug reports:", error);
        } finally {
            setIsLoading(false);
        }
    };

    const updateStatus = async (id: string, status: ErrorReport["status"]) => {
        try {
            const reportRef = doc(db, "bug_reports", id);
            await updateDoc(reportRef, { status });
            setReports((prev) =>
                prev.map((r) => (r.id === id ? { ...r, status } : r))
            );
        } catch (error) {
            console.error("Error updating status:", error);
        }
    };

    useEffect(() => {
        fetchReports();
    }, []);

    return {
        reports,
        isLoading,
        refreshReports: fetchReports,
        updateStatus,
    };
}
