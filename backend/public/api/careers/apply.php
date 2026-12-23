<?php
require_once __DIR__ . '/../../../app/config/database.php';
require_once __DIR__ . '/../../../auth/api-helper.php';
if($_SERVER['REQUEST_METHOD']!=='POST') jsonResponse(['success'=>false,'message'=>'Method not allowed.'],405);
try{
 if(!empty($_POST['website'])) jsonResponse(['success'=>true,'message'=>'Application received.']);
 $name=trim((string)($_POST['applicant_name']??''));$email=filter_var(trim((string)($_POST['email']??'')),FILTER_VALIDATE_EMAIL);
 $phone=trim((string)($_POST['phone']??''));$careerId=(int)($_POST['career_id']??0);
 if(mb_strlen($name)<2||mb_strlen($name)>190||!$email||mb_strlen($phone)<5||mb_strlen($phone)>60)jsonResponse(['success'=>false,'message'=>'Please provide a valid name, email and phone number.'],422);
 if(empty($_FILES['cv'])||$_FILES['cv']['error']!==UPLOAD_ERR_OK)jsonResponse(['success'=>false,'message'=>'Please attach your CV.'],422);
 $f=$_FILES['cv'];if($f['size']>5*1024*1024)jsonResponse(['success'=>false,'message'=>'CV must not exceed 5 MB.'],422);
 $ext=strtolower(pathinfo($f['name'],PATHINFO_EXTENSION));$allowed=['pdf'=>['application/pdf'],'doc'=>['application/msword'],'docx'=>['application/vnd.openxmlformats-officedocument.wordprocessingml.document']];
 if(!isset($allowed[$ext]))jsonResponse(['success'=>false,'message'=>'Upload a PDF, DOC or DOCX file.'],422);
 $mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);if(!in_array($mime,$allowed[$ext],true))jsonResponse(['success'=>false,'message'=>'The uploaded file type does not match its extension.'],422);
 $db=(new Database())->connect();$career=null;
 if($careerId>0){$q=$db->prepare("SELECT id FROM cms_careers WHERE id=:id AND status='published' AND (deadline IS NULL OR deadline>=CURDATE())");$q->execute(['id'=>$careerId]);$career=$q->fetchColumn();if(!$career)jsonResponse(['success'=>false,'message'=>'This opportunity is no longer accepting applications.'],410);}
 // Basic abuse control: limit repeated submissions from the same email address.
 $ip=substr((string)($_SERVER['REMOTE_ADDR']??''),0,45);$q=$db->prepare("SELECT COUNT(*) FROM cms_career_applications WHERE created_at>=DATE_SUB(NOW(),INTERVAL 30 MINUTE) AND email=:email");$q->execute(['email'=>$email]);if((int)$q->fetchColumn()>=5)jsonResponse(['success'=>false,'message'=>'Please wait before submitting another application.'],429);
 $storage=dirname(__DIR__,3).'/storage/career-applications';
 if(!is_dir($storage)&&!mkdir($storage,0700,true)&&!is_dir($storage))throw new RuntimeException('Private upload storage is unavailable.');
 $stored=bin2hex(random_bytes(24)).'.'.$ext;$target=$storage.'/'.$stored;
 if(!move_uploaded_file($f['tmp_name'],$target))throw new RuntimeException('Unable to store the uploaded CV.');
 $ref='FRPD-'.date('Y').'-'.strtoupper(bin2hex(random_bytes(4)));
 try{
  $s=$db->prepare("INSERT INTO cms_career_applications (career_id,reference_number,applicant_name,email,phone,education,experience,cover_letter,cv_stored_name,cv_original_name,cv_mime_type,cv_size) VALUES (:career,:ref,:name,:email,:phone,:education,:experience,:letter,:stored,:original,:mime,:size)");
  $s->execute(['career'=>$career?:null,'ref'=>$ref,'name'=>$name,'email'=>$email,'phone'=>$phone,'education'=>mb_substr(trim((string)($_POST['education']??'')),0,255),'experience'=>mb_substr(trim((string)($_POST['experience']??'')),0,255),'letter'=>mb_substr(trim((string)($_POST['cover_letter']??'')),0,10000),'stored'=>$stored,'original'=>mb_substr(basename((string)$f['name']),0,255),'mime'=>$mime,'size'=>(int)$f['size']]);
 }catch(Throwable $e){@unlink($target);throw $e;}
 jsonResponse(['success'=>true,'message'=>'Your application has been received.','reference_number'=>$ref],201);
}catch(Throwable $e){error_log('FRPD application submission: '.$e->getMessage());jsonResponse(['success'=>false,'message'=>'We could not submit your application. Please try again later.'],500);}
