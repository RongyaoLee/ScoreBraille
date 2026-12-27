package io.github.rongyaolee.scorebraille;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.UUID;

/**
 * One temporary JPEG, shared only with the chosen camera by an exact URI grant.
 * All file operations use the same private cache location, never a caller-supplied path.
 * The provider and activity run in the same process.
 */
public final class PhotoProvider extends ContentProvider {
    private static final String AUTHORITY = "io.github.rongyaolee.scorebraille.photo";
    private static final Object LOCK = new Object();
    private static Uri current;
    private static File photo;
    private static boolean writable;

    @Override public boolean onCreate() {
        synchronized (LOCK) {
            // A previous process may have been stopped while the camera was open.
            photo = new File(getContext().getCacheDir(), "scorebraille-camera.jpg");
            if (photo.exists()) photo.delete();
        }
        return true;
    }

    static Uri begin() throws IOException {
        synchronized (LOCK) {
            if (current != null || photo == null || !photo.createNewFile()) {
                throw new IOException("Photo cache unavailable");
            }
            String token = UUID.randomUUID().toString();
            current = new Uri.Builder().scheme("content").authority(AUTHORITY)
                    .appendPath(token).appendPath("Photo-" + token.substring(0, 6) + ".jpg").build();
            writable = true;
            return current;
        }
    }

    static boolean finish(Uri uri) {
        synchronized (LOCK) {
            if (current == null || !current.equals(uri) || !writable) return false;
            writable = false;
            try (FileInputStream in = new FileInputStream(photo)) {
                return in.read() == 0xff && in.read() == 0xd8 && in.read() == 0xff;
            } catch (IOException unreadable) {
                return false;
            }
        }
    }

    static void release(Uri uri) {
        synchronized (LOCK) {
            if (current == null || !current.equals(uri)) return;
            writable = false;
            current = null;
            photo.delete();
        }
    }

    @Override public String getType(Uri uri) {
        synchronized (LOCK) {
            return current != null && current.equals(uri) ? "image/jpeg" : null;
        }
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        synchronized (LOCK) {
            if (current == null || !current.equals(uri) || (!writable && !"r".equals(mode))) {
                throw new FileNotFoundException("Photo unavailable");
            }
            int flags = ParcelFileDescriptor.parseMode(mode) & ~ParcelFileDescriptor.MODE_CREATE;
            return ParcelFileDescriptor.open(photo, flags);
        }
    }

    @Override public Cursor query(Uri uri, String[] projection, String where,
                                   String[] args, String sort) {
        synchronized (LOCK) {
            if (current == null || !current.equals(uri)) return null;
            String[] columns = projection == null
                    ? new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE } : projection;
            MatrixCursor cursor = new MatrixCursor(columns, 1);
            MatrixCursor.RowBuilder row = cursor.newRow();
            for (String column : columns) {
                if (OpenableColumns.DISPLAY_NAME.equals(column)) row.add(uri.getLastPathSegment());
                else if (OpenableColumns.SIZE.equals(column)) row.add(photo.length());
                else row.add(null);
            }
            return cursor;
        }
    }

    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int update(Uri uri, ContentValues values, String where, String[] args) { return 0; }
    @Override public int delete(Uri uri, String where, String[] args) { return 0; }
}
