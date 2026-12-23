<?php
require_once __DIR__ . '/../../../auth/api-helper.php';
$auth=initializeAuth();$user=requireAuthenticatedUser($auth);
if($_SERVER['REQUEST_METHOD']!=='POST')jsonResponse(['success'=>false,'message'=>'Method not allowed.'],405);requireCsrfProtection();
if(!in_array(($user['role']??''),['Super Administrator','Administrator'],true))jsonResponse(['success'=>false,'message'=>'Upload permission denied.'],403);
if(empty($_FILES['file'])||$_FILES['file']['error']!==UPLOAD_ERR_OK)jsonResponse(['success'=>false,'message'=>'Choose a file.'],422);$f=$_FILES['file'];if($f['size']>10*1024*1024)jsonResponse(['success'=>false,'message'=>'Maximum file size is 10 MB.'],422);
$kind=(string)($_POST['kind']??'');$mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);$images=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'];$pdfs=['application/pdf'=>'pdf'];$allowed=$kind==='photo'?$images:($kind==='cv'?$pdfs:[]);if(!isset($allowed[$mime]))jsonResponse(['success'=>false,'message'=>$kind==='photo'?'Only JPG, PNG and WebP photos are allowed.':'Only PDF CV files are allowed.'],422);
$base=__DIR__.'/../../uploads/research-team';$dir=$base.($kind==='cv'?'/private':'/photos');if(!is_dir($dir)&&!mkdir($dir,0755,true))jsonResponse(['success'=>false,'message'=>'Upload directory unavailable.'],500);$name=bin2hex(random_bytes(18)).'.'.$allowed[$mime];if(!move_uploaded_file($f['tmp_name'],$dir.'/'.$name))jsonResponse(['success'=>false,'message'=>'File save failed.'],500);
if($kind==='photo')jsonResponse(['success'=>true,'url'=>'/api/research-team/photo.php?name='.$name],201);jsonResponse(['success'=>true,'file'=>'/api/research-team/cv.php?name='.$name],201);
