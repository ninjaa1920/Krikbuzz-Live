import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function formatUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
function signToken(userId) {
  const secret = process.env.JWT_SECRET;
  const expiresIn = process.env.JWT_EXPIRES_IN || "7d";

  return jwt.sign({ sub: String(userId) }, secret, { expiresIn });
}
export async function register(req,res,next){
  try{
    const {name,email,password}=req.body||{};
    if(typeof name!=="string"||name.trim().length<2||name.trim().length>60){
      return res.status(400).json({
        error:"The name must be between 2 to 60 character",
      });
    }
    if(typeof email!="string"||!EMAIL_REGEX.test(email.trim())){
      return res.status(400).json({
        error:"The email format is not correct",
      });
    }
    if(typeof password !== "string" || password.length < 6){
      return res.status(400).json({
        error:"The password must be of 6 characters",
      });
    }
    if(!process.env.JWT_SECRET){
      console.error("JWT_SECRET is missing in Server/.env");
      return res.status(500).json({
        error:"Server auth configuration error",
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const user=await User.create({
      name:name.trim(),
      email:email.trim().toLowerCase(),
      passwordHash,
      role:"fan",
    });
    const token=signToken(user._id);
    return res.status(201).json({
      token,
      user:formatUser(user),
    });
  }catch(err){
    if(err.code==11000){
      return res.status(409).json({
        error:"An account with this email already exixts",
      })
    }
    return next(err);
  }
}
export async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is missing in Server/.env");
      return res.status(500).json({ error: "Server auth configuration error" });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);

    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signToken(user._id);

    return res.status(200).json({
      token,
      user: formatUser(user),
    });
  } catch (err) {
    return next(err);
  }
}
export function getMe(req, res) {
  return res.json({ user: formatUser(req.user) });
}