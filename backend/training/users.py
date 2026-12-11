
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr, Field, model_validator
import sqlite3

from training.database import get_connection
from training.auth import hash_password, verify_password, create_access_token

from fastapi import Depends
from training.auth import get_current_user

router = APIRouter()


class UserRegister(BaseModel):
    nickname: str = Field(min_length=3, max_length=24)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str

    @model_validator(mode="after")
    def check_passwords(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


@router.post("/register")
def register_user(user: UserRegister):
    hashed_password = hash_password(user.password)

    try:
        with get_connection() as connection:
            cursor = connection.execute(
                """
                INSERT INTO users (nickname, email, hashed_password)
                VALUES (?, ?, ?)
                """,
                (
                    user.nickname,
                    str(user.email).lower(),
                    hashed_password
                )
            )

            user_id = cursor.lastrowid

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Nickname or email already exists"
        )

    return {
        "message": "Registration successful",
        "user": {
            "id": user_id,
            "nickname": user.nickname,
            "email": str(user.email).lower()
        }
    }

class UserLogin(BaseModel):
    email: EmailStr
    password: str


@router.post("/login")
def login_user(user: UserLogin):
    with get_connection() as connection:
        account = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (str(user.email).lower(),)
        ).fetchone()

    if account is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    if not verify_password(
        user.password,
        account["hashed_password"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    access_token = create_access_token(account["id"])

    return {
        "message": "Login successful",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": account["id"],
            "nickname": account["nickname"],
            "email": account["email"]
        }
    }

@router.get("/me")
def get_my_profile(current_user: dict = Depends(get_current_user)):
    return {
        "message": "Authenticated successfully",
        "user": current_user
    }
