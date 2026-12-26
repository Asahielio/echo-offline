package app.echo.offline.observe;
import android.app.*;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import android.accessibilityservice.AccessibilityServiceInfo;
import org.json.*;
import java.util.*;

// A single UiAutomation connection avoids repeatedly disabling accessibility on WebView 91.
// Ephemeral GitHub Android emulators only. No runtime permissions or app-side debug access.
public final class Observe extends Instrumentation {
    private static final Set<String> PACKAGES=new HashSet<>(Arrays.asList(
        "app.echo.offline.practice","com.android.permissioncontroller","com.google.android.permissioncontroller",
        "com.android.documentsui","com.google.android.documentsui"));
    public void onCreate(Bundle args){super.onCreate(args);start();}
    static String trim(CharSequence s){return s==null?"":s.toString().replace('\n',' ').replace('\r',' ').trim();}
    void visit(AccessibilityNodeInfo node,JSONArray rows,int depth)throws Exception{
        if(depth>40||rows.length()>240)return;
        String pkg=trim(node.getPackageName());
        if(!PACKAGES.contains(pkg))return;
        if(node.isVisibleToUser()){
            Rect b=new Rect();node.getBoundsInScreen(b);
            String text=trim(node.getText());
            if(text.isEmpty())text=trim(node.getContentDescription());
            String id=trim(node.getViewIdResourceName());
            if(!text.isEmpty()||!id.isEmpty()){
                String bounds="["+Math.max(0,b.left)+","+Math.max(0,b.top)+"]["+Math.max(0,b.right)+","+Math.max(0,b.bottom)+"]";
                rows.put(new JSONArray().put(text.substring(0,Math.min(text.length(),120))).put(id).put(bounds));
            }
        }
        for(int i=0;i<node.getChildCount();i++){
            AccessibilityNodeInfo c=node.getChild(i);
            if(c!=null)try{visit(c,rows,depth+1);}finally{c.recycle();}
        }
    }
    public void onStart(){
        Bundle result=new Bundle();
        try{
            UiAutomation u=getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES);
            AccessibilityServiceInfo config=u.getServiceInfo();
            config.flags|=AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS|AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
            u.setServiceInfo(config);
            long until=SystemClock.elapsedRealtime()+480000L;
            while(SystemClock.elapsedRealtime()<until){
                AccessibilityNodeInfo r=u.getRootInActiveWindow();
                if(r!=null)try{
                    JSONArray nodes=new JSONArray();
                    visit(r,nodes,0);
                    JSONObject row=new JSONObject().put("package",trim(r.getPackageName())).put("nodes",nodes);
                    Bundle b=new Bundle();
                    b.putString("stream","TREE "+row.toString()+"\n");
                    sendStatus(0,b);
                }finally{r.recycle();}
                SystemClock.sleep(670);
            }
            finish(Activity.RESULT_OK,result);
        }catch(Exception e){
            result.putString("stream","Observer stopped "+e.getClass().getSimpleName());
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
