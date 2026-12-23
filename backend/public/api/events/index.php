<?php
/**
 * FRPD Events & Workshops API.
 * Uses existing cms_events and cms_event_translations tables.
 * Required additive migration: database/migrations/20261215_events_cms_upgrade.sql
 */
require_once __DIR__ . '/../../../auth/api-helper.php';
require_once __DIR__ . '/../../../app/config/database.php';

$auth = initializeAuth();
$user = requireAuthenticatedUser($auth);
$db = (new Database())->connect();

const EVENT_LANGUAGES = ['en', 'ar', 'fr', 'de', 'zh'];
const EVENT_STATUSES = ['draft', 'published', 'archived'];

function eventPermission(PDO $db, array $user, string $key): void {
    $stmt = $db->prepare("SELECT 1 FROM cms_role_permissions rp JOIN cms_permissions p ON p.id=rp.permission_id WHERE rp.role_id=:role_id AND p.permission_key=:permission LIMIT 1");
    $stmt->execute(['role_id'=>(int)$user['role_id'], 'permission'=>$key]);
    if (!$stmt->fetchColumn()) jsonResponse(['success'=>false,'message'=>'You do not have permission to perform this action.'],403);
}
function eventOwner(array $user, array $event): void {
    if (($user['role'] ?? '') === 'Author' && (int)($event['created_by'] ?? 0) !== (int)$user['id']) {
        jsonResponse(['success'=>false,'message'=>'Authors can access only events they created.'],403);
    }
}
function eventSlug(string $slug, string $title): string {
    $s = mb_strtolower(trim($slug !== '' ? $slug : $title), 'UTF-8');
    $s = trim((string)preg_replace('/[^\p{L}\p{N}]+/u','-',$s),'-');
    if ($s === '') jsonResponse(['success'=>false,'message'=>'A valid event slug is required.'],422);
    return mb_substr($s,0,190);
}
function eventTranslations($input): array {
    if (!is_array($input)) jsonResponse(['success'=>false,'message'=>'Add at least one event language.'],422);
    $out=[];
    foreach ($input as $lang=>$row) {
        if (!in_array($lang, EVENT_LANGUAGES,true) || !is_array($row)) continue;
        $title=trim((string)($row['title']??''));
        if ($title==='') continue;
        $out[$lang]=['title'=>mb_substr($title,0,255),'description'=>(string)($row['description']??'')];
    }
    if (!$out) jsonResponse(['success'=>false,'message'=>'At least one language must have an event title.'],422);
    return $out;
}
function eventDate($value, string $field): ?string {
    if ($value===null || trim((string)$value)==='') return null;
    $v=str_replace('T',' ',trim((string)$value));
    if (strlen($v)===16) $v .= ':00';
    $d=DateTime::createFromFormat('Y-m-d H:i:s',$v);
    if (!$d || $d->format('Y-m-d H:i:s')!==$v) jsonResponse(['success'=>false,'message'=>"Invalid {$field}. Use YYYY-MM-DD HH:MM."],422);
    return $v;
}
function eventFind(PDO $db,int $id): ?array {
    $s=$db->prepare("SELECT id,slug,event_type,start_date,end_date,location,registration_url,featured_media_id,speaker,event_time,registration_deadline,fee,contact_email,status,created_by,created_at,updated_at FROM cms_events WHERE id=:id");
    $s->execute(['id'=>$id]); $e=$s->fetch();
    if (!$e) return null;
    $t=$db->prepare("SELECT language_code,title,description FROM cms_event_translations WHERE event_id=:id");
    $t->execute(['id'=>$id]); $e['translations']=[];
    foreach($t->fetchAll() as $r) $e['translations'][$r['language_code']]=['title'=>$r['title'],'description'=>$r['description']];
    return $e;
}
function eventMedia(PDO $db,$id): ?int {
    if ($id===null || $id==='') return null;
    $id=filter_var($id,FILTER_VALIDATE_INT);
    if (!$id || $id<1) jsonResponse(['success'=>false,'message'=>'Invalid featured image.'],422);
    $s=$db->prepare("SELECT id,mime_type FROM cms_media WHERE id=:id");
    $s->execute(['id'=>$id]); $m=$s->fetch();
    if (!$m || !in_array($m['mime_type'],['image/jpeg','image/png','image/webp'],true)) jsonResponse(['success'=>false,'message'=>'Featured image must be an existing JPG, PNG or WebP image.'],422);
    return (int)$m['id'];
}
$method=$_SERVER['REQUEST_METHOD'];
try {
    if ($method==='GET') {
        eventPermission($db,$user,'events.view');
        $id=(int)($_GET['id']??0);
        if ($id>0) {
            $event=eventFind($db,$id);
            if (!$event) jsonResponse(['success'=>false,'message'=>'Event not found.'],404);
            eventOwner($user,$event);
            jsonResponse(['success'=>true,'event'=>$event]);
        }
        $page=max(1,(int)($_GET['page']??1)); $per=min(50,max(1,(int)($_GET['per_page']??10))); $offset=($page-1)*$per;
        $where=[]; $params=[];
        if (($user['role']??'')==='Author') { $where[]='e.created_by=:owner'; $params['owner']=(int)$user['id']; }
        if (!empty($_GET['status'])) {
            if (!in_array($_GET['status'],EVENT_STATUSES,true)) jsonResponse(['success'=>false,'message'=>'Invalid status filter.'],422);
            $where[]='e.status=:status'; $params['status']=$_GET['status'];
        }
        if (!empty($_GET['event_type'])) { $where[]='e.event_type=:event_type'; $params['event_type']=mb_substr(trim((string)$_GET['event_type']),0,100); }
        if (!empty($_GET['q'])) { $where[]="(e.slug LIKE :q1 OR t.title LIKE :q2 OR e.location LIKE :q3)"; $q='%'.trim((string)$_GET['q']).'%'; $params['q1']=$q; $params['q2']=$q; $params['q3']=$q; }
        $clause=$where?'WHERE '.implode(' AND ',$where):'';
        $count=$db->prepare("SELECT COUNT(DISTINCT e.id) FROM cms_events e LEFT JOIN cms_event_translations t ON t.event_id=e.id AND t.language_code='en' $clause");
        $count->execute($params); $total=(int)$count->fetchColumn();
        $stmt=$db->prepare("SELECT e.id,e.slug,e.event_type,e.start_date,e.end_date,e.location,e.registration_url,e.featured_media_id,e.speaker,e.event_time,e.registration_deadline,e.fee,e.contact_email,e.status,e.created_at,e.updated_at,COALESCE(t.title,(SELECT t2.title FROM cms_event_translations t2 WHERE t2.event_id=e.id ORDER BY t2.language_code LIMIT 1)) AS title FROM cms_events e LEFT JOIN cms_event_translations t ON t.event_id=e.id AND t.language_code='en' $clause GROUP BY e.id ORDER BY e.updated_at DESC,e.id DESC LIMIT :limit OFFSET :offset");
        foreach($params as $k=>$v) $stmt->bindValue(':'.$k,$v);
        $stmt->bindValue(':limit',$per,PDO::PARAM_INT); $stmt->bindValue(':offset',$offset,PDO::PARAM_INT); $stmt->execute();
        jsonResponse(['success'=>true,'events'=>$stmt->fetchAll(),'pagination'=>['page'=>$page,'per_page'=>$per,'total'=>$total,'total_pages'=>(int)ceil($total/$per)]]);
    }
    if (!in_array($method,['POST','PUT','DELETE'],true)) jsonResponse(['success'=>false,'message'=>'Method not allowed.'],405);
    requireCsrfProtection();
    $input=json_decode(file_get_contents('php://input'),true) ?? [];
    if ($method==='POST') {
        eventPermission($db,$user,'events.create');
        $translations=eventTranslations($input['translations']??[]);
        $title=$translations['en']['title']??reset($translations)['title'];
        $slug=eventSlug((string)($input['slug']??''),$title);
        $status=(string)($input['status']??'draft');
        if (!in_array($status,EVENT_STATUSES,true)) jsonResponse(['success'=>false,'message'=>'Invalid event status.'],422);
        if ($status==='published') eventPermission($db,$user,'events.publish');
        $start=eventDate($input['start_date']??null,'start date'); $end=eventDate($input['end_date']??null,'end date');
        if ($start && $end && $end<$start) jsonResponse(['success'=>false,'message'=>'End date cannot be earlier than start date.'],422);
        $media=eventMedia($db,$input['featured_media_id']??null);
        $db->beginTransaction();
        try {
            $s=$db->prepare("INSERT INTO cms_events (slug,event_type,start_date,end_date,location,registration_url,featured_media_id,speaker,event_time,registration_deadline,fee,contact_email,status,created_by) VALUES (:slug,:type,:start,:end,:location,:url,:media,:speaker,:time,:deadline,:fee,:email,:status,:owner)");
            $s->execute(['slug'=>$slug,'type'=>trim((string)($input['event_type']??''))?:null,'start'=>$start,'end'=>$end,'location'=>trim((string)($input['location']??''))?:null,'url'=>trim((string)($input['registration_url']??''))?:null,'media'=>$media,'speaker'=>trim((string)($input['speaker']??''))?:null,'time'=>trim((string)($input['event_time']??''))?:null,'deadline'=>!empty($input['registration_deadline'])?$input['registration_deadline']:null,'fee'=>trim((string)($input['fee']??''))?:null,'email'=>trim((string)($input['contact_email']??''))?:null,'status'=>$status,'owner'=>(int)$user['id']]);
            $id=(int)$db->lastInsertId();
            $tr=$db->prepare("INSERT INTO cms_event_translations (event_id,language_code,title,description) VALUES (:id,:lang,:title,:description)");
            foreach($translations as $lang=>$row) $tr->execute(['id'=>$id,'lang'=>$lang,'title'=>$row['title'],'description'=>$row['description']]);
            $db->commit();
        } catch(Throwable $e) { $db->rollBack(); throw $e; }
        jsonResponse(['success'=>true,'message'=>'Event created successfully.','event'=>eventFind($db,$id)],201);
    }
    if ($method==='PUT') {
        $id=(int)($input['id']??0); if ($id<1) jsonResponse(['success'=>false,'message'=>'Event ID is required.'],422);
        $existing=eventFind($db,$id); if (!$existing) jsonResponse(['success'=>false,'message'=>'Event not found.'],404);
        eventOwner($user,$existing); eventPermission($db,$user,'events.edit');
        $translations=eventTranslations($input['translations']??[]);
        $title=$translations['en']['title']??reset($translations)['title'];
        $slug=eventSlug((string)($input['slug']??$existing['slug']),$title);
        $status=(string)($input['status']??$existing['status']);
        if (!in_array($status,EVENT_STATUSES,true)) jsonResponse(['success'=>false,'message'=>'Invalid event status.'],422);
        if ($status==='published' && $existing['status']!=='published') eventPermission($db,$user,'events.publish');
        $start=eventDate($input['start_date']??null,'start date'); $end=eventDate($input['end_date']??null,'end date');
        if ($start && $end && $end<$start) jsonResponse(['success'=>false,'message'=>'End date cannot be earlier than start date.'],422);
        $media=array_key_exists('featured_media_id',$input)?eventMedia($db,$input['featured_media_id']):($existing['featured_media_id']?(int)$existing['featured_media_id']:null);
        $db->beginTransaction();
        try {
            $s=$db->prepare("UPDATE cms_events SET slug=:slug,event_type=:type,start_date=:start,end_date=:end,location=:location,registration_url=:url,featured_media_id=:media,speaker=:speaker,event_time=:time,registration_deadline=:deadline,fee=:fee,contact_email=:email,status=:status WHERE id=:id");
            $s->execute(['slug'=>$slug,'type'=>trim((string)($input['event_type']??''))?:null,'start'=>$start,'end'=>$end,'location'=>trim((string)($input['location']??''))?:null,'url'=>trim((string)($input['registration_url']??''))?:null,'media'=>$media,'speaker'=>trim((string)($input['speaker']??''))?:null,'time'=>trim((string)($input['event_time']??''))?:null,'deadline'=>!empty($input['registration_deadline'])?$input['registration_deadline']:null,'fee'=>trim((string)($input['fee']??''))?:null,'email'=>trim((string)($input['contact_email']??''))?:null,'status'=>$status,'id'=>$id]);
            $del=$db->prepare("DELETE FROM cms_event_translations WHERE event_id=:id"); $del->execute(['id'=>$id]);
            $tr=$db->prepare("INSERT INTO cms_event_translations (event_id,language_code,title,description) VALUES (:id,:lang,:title,:description)");
            foreach($translations as $lang=>$row) $tr->execute(['id'=>$id,'lang'=>$lang,'title'=>$row['title'],'description'=>$row['description']]);
            $db->commit();
        } catch(Throwable $e) { $db->rollBack(); throw $e; }
        jsonResponse(['success'=>true,'message'=>'Event updated successfully.','event'=>eventFind($db,$id)]);
    }
    if ($method==='DELETE') {
        $id=(int)($_GET['id']??$input['id']??0); if ($id<1) jsonResponse(['success'=>false,'message'=>'Event ID is required.'],422);
        $existing=eventFind($db,$id); if (!$existing) jsonResponse(['success'=>false,'message'=>'Event not found.'],404);
        eventOwner($user,$existing); eventPermission($db,$user,'events.delete');
        $s=$db->prepare("DELETE FROM cms_events WHERE id=:id"); $s->execute(['id'=>$id]);
        jsonResponse(['success'=>true,'message'=>'Event deleted successfully.']);
    }
} catch(PDOException $e) {
    error_log('FRPD events API database error: '.$e->getMessage());
    $message=$e->getCode()==='23000'?'The event slug is already in use.':'A database error occurred while processing the event.';
    jsonResponse(['success'=>false,'message'=>$message],$e->getCode()==='23000'?409:500);
} catch(Throwable $e) {
    error_log('FRPD events API error: '.$e->getMessage());
    jsonResponse(['success'=>false,'message'=>'An unexpected server error occurred.'],500);
}
