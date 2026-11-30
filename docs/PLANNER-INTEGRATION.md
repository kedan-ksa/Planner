# Planner Integration

Microsoft Graph مع OAuth delegated permissions. التسلسل: دخول Microsoft → تفعيل الاتصال → قراءة `/me/planner/plans` → ربط Plan بمبادرة → مزامنة Tasks → SyncJob وSyncLog. المفاتيح الخارجية فريدة، لذلك تكون upserts بلا تكرار.

الأذونات المستخدمة: `Tasks.Read` لقراءة Planner، و`Files.Read.All` و`Sites.Read.All` لعرض ملفات SharePoint المتاحة للمستخدم، و`offline_access` لتجديد رمز الوصول. يجب منح Admin Consent في Entra ثم إعادة تسجيل الدخول.

تبقى المحاور والأهداف والمؤشرات والتقارير مصدرها المنصة. Planner مصدر بيانات المهمة الأساسية والتكليفات. يستطيع المساهم حفظ تحديث الإنجاز في المنصة؛ تبقى قيمته المحلية بعد المزامنة إلى أن يختار «اعتماد آخر نسبة مستوردة من Planner». لا تُرسل تعديلات المنصة إلى Planner حاليًا؛ يتطلب ذلك موافقة Entra إضافية على `Tasks.ReadWrite` وآلية تعارض تعتمد على ETag.

تعمل المزامنة الآلية عبر `.github/workflows/planner-sync.yml` كل ساعة. يفحص المسار `/api/planner/scheduled-sync` الخطط المربوطة بالمبادرات ويطبق فترة الاتصال (`EVERY_HOUR` أو `EVERY_6_HOURS` أو `DAILY`) في دفعات من ثلاث خطط. يعتمد الطلب على `CRON_SECRET` إذا ضُبطت القيمة نفسها في GitHub Secrets وبيئة Worker، وإلا يستخدم `AUTH_SECRET` الموجود في البيئتين. تسجل كل مزامنة في `SyncJob` و`SyncLog`، ويمنع قفل الخطة تشغيل مزامنتين لها بالتوازي.

يمكن للمدير إضافة مساهم أو مراجع من أي إدارة إلى فريق المهمة. لا يظهر للمستخدم العادي إلا ما أُسند إليه في Planner أو المنصة أو فريق المهمة. التحقق من صلاحية التعديل يتم على الخادم. لا تُطبع الرموز في السجلات، وتبقى أسرار التطبيق في Cloudflare/GitHub Secrets. يوصى بتشفير refresh/access tokens على مستوى التطبيق ومعالجة `429 Retry-After` من Graph.
