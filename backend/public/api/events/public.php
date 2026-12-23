<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';
try {
    $db = (new Database())->connect();
    $language = strtolower(trim((string)($_GET['language'] ?? 'en')));
    if (!in_array($language, ['en','ar','fr','de','zh'], true)) $language = 'en';
    $stmt = $db->prepare("SELECT e.id,e.event_type,e.start_date,e.end_date,e.location,e.registration_url,e.speaker,e.event_time,t.title,t.description
        FROM cms_events e LEFT JOIN cms_event_translations t ON t.event_id=e.id AND t.language_code=:language
        WHERE e.status='published' ORDER BY e.start_date IS NULL,e.start_date ASC,e.id DESC");
    $stmt->execute(['language'=>$language]); $rows=$stmt->fetchAll(PDO::FETCH_ASSOC);
    $fallbackStmt=$db->prepare("SELECT title,description FROM cms_event_translations WHERE event_id=:id
        ORDER BY CASE WHEN language_code='en' THEN 0 ELSE 1 END LIMIT 1");
    $colors=['Workshop'=>'bg-purple-600','Seminar'=>'bg-blue-600','Conference'=>'bg-indigo-600','Webinar'=>'bg-blue-600','Roundtable'=>'bg-teal-600','Training'=>'bg-green-600','Other'=>'bg-gray-600'];
    $labels=[
      'ar'=>['Workshop'=>'ورشة عمل','Seminar'=>'ندوة','Conference'=>'مؤتمر','Webinar'=>'ندوة عبر الإنترنت','Roundtable'=>'مائدة مستديرة','Training'=>'تدريب','Other'=>'أخرى'],
      'fr'=>['Workshop'=>'Atelier','Seminar'=>'Séminaire','Conference'=>'Conférence','Webinar'=>'Webinaire','Roundtable'=>'Table ronde','Training'=>'Formation','Other'=>'Autre'],
      'de'=>['Workshop'=>'Workshop','Seminar'=>'Seminar','Conference'=>'Konferenz','Webinar'=>'Webinar','Roundtable'=>'Runder Tisch','Training'=>'Schulung','Other'=>'Sonstiges'],
      'zh'=>['Workshop'=>'研讨会','Seminar'=>'专题讲座','Conference'=>'会议','Webinar'=>'网络研讨会','Roundtable'=>'圆桌会议','Training'=>'培训','Other'=>'其他']
    ];
    $statuses=['en'=>'Registration Open','ar'=>'التسجيل مفتوح','fr'=>'Inscriptions ouvertes','de'=>'Anmeldung geöffnet','zh'=>'开放注册'];
    $events=[];
    foreach($rows as $r) {
        $title=trim((string)($r['title']??'')); $description=(string)($r['description']??'');
        if($title==='') { $fallbackStmt->execute(['id'=>(int)$r['id']]); $f=$fallbackStmt->fetch(PDO::FETCH_ASSOC); if(!$f) continue; $title=$f['title']; $description=$f['description']??''; }
        $type=(string)($r['event_type']?:'Other'); $date='';
        if(!empty($r['start_date'])) { $d=new DateTime($r['start_date']); $date=$d->format('j F Y'); if(!empty($r['end_date']) && substr($r['end_date'],0,10)!==$d->format('Y-m-d')) $date.=' – '.(new DateTime($r['end_date']))->format('j F Y'); }
        $url=trim((string)($r['registration_url']??''));
        $events[]=['id'=>'cms-'.(int)$r['id'],'type'=>$labels[$language][$type]??$type,'typeColor'=>$colors[$type]??'bg-gray-600','title'=>$title,
          'speaker'=>(string)($r['speaker']??''),'date'=>$date,'time'=>(string)($r['event_time']??''),'location'=>(string)($r['location']??''),
          'description'=>$description,'imageUrl'=>'/assets/images/workshop/workshop-01.jpeg','registrationUrl'=>$url!==''?$url:'/pages/contact',
          'status'=>$statuses[$language]??$statuses['en'],'statusColor'=>'text-green-500'];
    }
    jsonResponse(['success'=>true,'events'=>$events]);
} catch(Throwable $e) { error_log('FRPD public events feed error: '.$e->getMessage()); jsonResponse(['success'=>false,'message'=>'Published events are temporarily unavailable.'],500); }
