import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;
import java.util.Arrays;
import java.security.MessageDigest;

// Run locally with Google's com.android.tools.build:apksig library and JDK 17+.
// Pass only paths and an alias as arguments. The password never goes on the command line.
public final class SignRelease {
    // Windows helper passes the original random bytes via a private pipe.
    // Preserve the existing four-argument local developer entry point.
    private static char[] readPassword(boolean piped) throws Exception {
        if (!piped) return System.getenv("SB_LOCAL_PASSPHRASE").toCharArray();
        byte[] raw = System.in.readNBytes(37);
        try {
            if (raw.length != 36) throw new IllegalArgumentException("Invalid password length");
            byte[] encoded = java.util.Base64.getEncoder().encode(raw);
            char[] result = new char[encoded.length];
            for (int i=0; i<encoded.length; i++) result[i]=(char)encoded[i];
            Arrays.fill(encoded, (byte)0);
            return result;
        } finally { Arrays.fill(raw, (byte)0); }
    }

    public static void main(String[] args) throws Exception {
        if (args.length == 1 && "--check-runtime".equals(args[0])) {
            Class.forName("com.android.apksig.ApkSigner");
            Class.forName("com.android.apksig.ApkVerifier");
            return;
        }
        if (args.length != 4 && args.length != 5)
            throw new IllegalArgumentException("Unexpected argument count");
        KeyStore store = KeyStore.getInstance("PKCS12");
        boolean piped = args.length == 5;
        char[] password = readPassword(piped);
        PrivateKey key;
        X509Certificate cert;
        try {
            try (var in = new FileInputStream(args[0])) { store.load(in, password); }
            cert = (X509Certificate)store.getCertificate(args[1]);
            if (cert == null) throw new IllegalStateException("No release certificate");
            cert.checkValidity();
            if (piped) {
                byte[] digest = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
                if (!java.util.HexFormat.of().formatHex(digest).equals(args[4])) {
                    throw new SecurityException("Wrong release certificate");
                }
            }
            key = (PrivateKey)store.getKey(args[1], password);
            if (key == null) throw new IllegalStateException("No signing key");
        } finally { Arrays.fill(password, '\0'); }
        var signer = new ApkSigner.SignerConfig.Builder(args[1], key, List.of(cert)).build();
        File dest = new File(args[3]);
        new ApkSigner.Builder(List.of(signer))
            .setInputApk(new File(args[2])).setOutputApk(dest)
            .setV1SigningEnabled(true).setV2SigningEnabled(true)
            .setV3SigningEnabled(true).setV4SigningEnabled(false)
            .setDebuggableApkPermitted(false).build().sign();
        var result = new ApkVerifier.Builder(dest).build().verify();
        if (!result.isVerified() || !result.isVerifiedUsingV1Scheme()
            || !result.isVerifiedUsingV2Scheme() || !result.isVerifiedUsingV3Scheme()
            || !result.getSignerCertificates().equals(List.of(cert))) {
            throw new IllegalStateException("Release signature did not verify: " + result.getErrors());
        }
        System.out.println("Verified Android v1, v2 and v3 signatures with the selected certificate.");
    }
}
