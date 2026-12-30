export class LapRecorder {
 start(session){
  this.session={version:5,...session,columns:['race_s','driver','lap','track_m','x_m','z_m','speed_kmh','throttle','brake','steering_rad','wheels_off','nearest_driver','nearest_m','finished','gear','rpm','longitudinal_ms2','lateral_ms2','abs_active','tc_active','requested_steer','requested_throttle','requested_brake','front_slip_rad','rear_slip_rad','yaw_rate_rad_s','drive_force_n','digital_pedals','body_height_m','suspension_heave_velocity_ms','body_pitch_rad','body_roll_rad','wheel_loads_n','wheel_travel_m','raw_stick_steer','steering_rate'],samples:[]};
  this.next=0;
 }
 capture(time,drivers){
  if(!this.session||time<this.next)return;
  this.next=time+.099;
  const round=n=>Number.isFinite(n)?Math.round(n*1000)/1000:null;
  for(const driver of drivers){
   const car=driver.car;
   let nearest=null,distance=Infinity;
   for(const other of drivers){
    if(other===driver||other.finished)continue;
    const d=Math.hypot(other.car.x-car.x,other.car.z-car.z);
    if(d<distance){distance=d;nearest=other.id;}
   }
   this.session.samples.push([round(time),driver.id,driver.lap,round(driver.s),round(car.x),round(car.z),round(Math.hypot(car.u,car.v)*3.6),round(car.throttle),round(car.brake),round(car.steer),driver.off,nearest,nearest?round(distance):null,driver.finished,car.gear,round(car.rpm),round(car.ax),round(car.ay),!!car.abs,!!car.tc,round(car.requestedSteer),round(car.requestedThrottle),round(car.requestedBrake),round(car.frontSlip),round(car.rearSlip),round(car.r),round(car.driveForce),car.digitalPedals??null,round(car.y),round(car.suspension?.heightV),round(car.suspension?.pitch),round(car.suspension?.roll),car.tyres?.map(t=>round(t.load))??null,car.suspension?.wheelTravel?.map(round)??null,round(car.rawSteer),round(car.steeringRate)]);
  }
 }
}
