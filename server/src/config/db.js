import mongoose from 'mongoose';
import './env.js';

export const dbConfig = {
  uri: process.env.MONGODB_URI || process.env.MONGODB_URL || '',
  dbName: process.env.MONGODB_DB_NAME || 'tradex',
};

export function getDatabaseConfig() {
  const uri = process.env.MONGODB_URI || process.env.MONGODB_URL;
  const dbName = process.env.MONGODB_DB_NAME || 'tradex';

  if (!uri) {
    throw new Error('MONGODB_URI is not defined in server/.env');
  }

  return { uri, dbName };
}

export async function connectDB() {
  const { uri, dbName } = getDatabaseConfig();

  const conn = await mongoose.connect(uri, {
    dbName,
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`MongoDB connected successfully (db: ${conn.connection.name})`);
  return conn;
}
