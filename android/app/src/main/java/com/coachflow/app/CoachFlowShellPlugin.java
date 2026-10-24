package com.coachflow.app;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import org.json.JSONObject;

@CapacitorPlugin(name="CoachFlowShell")
public class CoachFlowShellPlugin extends Plugin {
    @PluginMethod
    public void getRuntime(PluginCall call) {
        try (InputStream input = getContext().getAssets().open("coachflow-native.json")) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream(); byte[] chunk = new byte[4096]; int count;
            while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
            JSONObject data = new JSONObject(new String(buffer.toByteArray(), StandardCharsets.UTF_8));
            String packageId = getContext().getPackageName();
            String expected = packageId.endsWith(".test") ? "test" : "production";
            if (!packageId.equals(data.getString("applicationId")) || !expected.equals(data.getString("environment"))) {
                call.reject("Native profile mismatch"); return;
            }
            int actualVersion = getContext().getPackageManager().getPackageInfo(packageId, 0).versionCode;
            data.put("versionCode", actualVersion);
            call.resolve(JSObject.fromJSONObject(data));
        } catch (Exception error) { call.reject("Native runtime configuration unavailable"); }
    }
}
