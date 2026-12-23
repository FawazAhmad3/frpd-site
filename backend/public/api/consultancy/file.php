<?php
$name=(string)($_GET['name']??'');
if(!preg_match('/^[a-f0-9]{36}\.(jpg|png|webp|pdf)$/',$name)){http_response_code(404);exit;}
$path=__DIR__.'/../../uploads/consultancy/'.$name;
if(!is_file($path)){http_response_code(404);exit;}
$ext=pathinfo($name,PATHINFO_EXTENSION);$types=['jpg'=>'image/jpeg','png'=>'image/png','webp'=>'image/webp','pdf'=>'application/pdf'];
header('Content-Type: '.$types[$ext]);header('X-Content-Type-Options: nosniff');header('Content-Disposition: inline; filename="'.$name.'"');header('Content-Length: '.filesize($path));readfile($path);
