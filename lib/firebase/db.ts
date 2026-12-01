import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  query,
  Timestamp,
  DocumentData,
  QueryConstraint,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db } from "./config";

/**
 * Genel CRUD işlemleri için helper fonksiyonlar
 */

// Koleksiyondan tüm dokümanları getir
export const getAll = async <T>(collectionName: string): Promise<T[]> => {
  try {
    const querySnapshot = await getDocs(collection(db, collectionName));
    return querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as T[];
  } catch (error) {
    console.error(`Error fetching ${collectionName}:`, error);
    throw error;
  }
};

// Yeni doküman ekle
export const add = async <T extends DocumentData>(
  collectionName: string,
  data: T
): Promise<string> => {
  try {
    const docRef = await addDoc(collection(db, collectionName), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    console.error(`Error adding to ${collectionName}:`, error);
    throw error;
  }
};

// Doküman güncelle
export const update = async <T extends DocumentData>(
  collectionName: string,
  id: string,
  data: Partial<T>
): Promise<void> => {
  try {
    const docRef = doc(db, collectionName, id);
    await updateDoc(docRef, {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error(`Error updating ${collectionName}/${id}:`, error);
    throw error;
  }
};

// Filtreli query
export const queryDocuments = async <T>(
  collectionName: string,
  constraints: QueryConstraint[]
): Promise<T[]> => {
  try {
    const q = query(collection(db, collectionName), ...constraints);
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as T[];
  } catch (error) {
    console.error(`Error querying ${collectionName}:`, error);
    throw error;
  }
};

/**
 * Batch işlemler (atomik işlemler için)
 */
export const batchWrite = async (
  operations: Array<{
    type: "set" | "update" | "delete";
    collection: string;
    id: string;
    data?: any;
  }>
): Promise<void> => {
  try {
    const batch = writeBatch(db);

    operations.forEach((op) => {
      const docRef = doc(db, op.collection, op.id);

      switch (op.type) {
        case "set":
          batch.set(docRef, { ...op.data, updatedAt: serverTimestamp() });
          break;
        case "update":
          batch.update(docRef, { ...op.data, updatedAt: serverTimestamp() });
          break;
        case "delete":
          batch.delete(docRef);
          break;
      }
    });

    await batch.commit();
  } catch (error) {
    console.error("Error in batch write:", error);
    throw error;
  }
};

export { serverTimestamp, Timestamp };
