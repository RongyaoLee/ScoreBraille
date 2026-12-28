import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

// Run locally with Google's com.android.tools.build:apksig library and JDK 17+.
// Pass only paths and an alias as arguments. Read the password only from a private pipe.
public final class SignRelease {
    public static void main(String[] args) throws Exception {
        KeyStore store = KeyStore.getInstance("PKCS12");
        char[] password = new java.io.BufferedReader(new java.io.InputStreamReader(System.in, java.nio.charset.StandardCharsets.US_ASCII)).readLine().toCharArray();
        try (var in = new FileInputStream(args[0])) { store.load(in, password); }
        PrivateKey key = (PrivateKey)store.getKey(args[1], password);
        java.util.Arrays.fill(password, '\0');
        X509Certificate cert = (X509Certificate)store.getCertificate(args[1]);
        cert.checkValidity();
        String digest = java.util.HexFormat.of().formatHex(
            java.security.MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
        if (!digest.equals("TEST_CERT_SHA")) {
            throw new IllegalStateException("This is not the original ScoreBraille signing certificate.");
        }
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
